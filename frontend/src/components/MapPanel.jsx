import { Fragment, useEffect, useMemo, useState } from 'react'
import L from 'leaflet'
import { CircleMarker, GeoJSON, MapContainer, Marker, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet'
import { Layers3, MapPinOff, Search } from 'lucide-react'

const EMPTY_FEATURES = Object.freeze([])

function validCoordinate(item) {
  if (item.longitude === null || item.longitude === undefined || item.longitude === ''
    || item.latitude === null || item.latitude === undefined || item.latitude === '') return false
  const longitude = Number(item.longitude)
  const latitude = Number(item.latitude)
  return Number.isFinite(longitude) && Number.isFinite(latitude)
    && longitude >= -180 && longitude <= 180 && latitude >= -90 && latitude <= 90
}

function dateYear(value) {
  const match = String(value || '').slice(0, 10).match(/^(\d{4})-\d{2}-\d{2}$/)
  return match ? match[1] : ''
}

function formatDate(value) {
  const date = String(value || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Tanggal tidak tersedia'
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })
    .format(new Date(`${date}T00:00:00`))
}

function sourceUrl(value) {
  const rawUrl = String(value || '').match(/https?:\/\/[^\s]+/)?.[0]?.replace(/[),.]+$/, '')
  if (!rawUrl) return null
  try {
    const url = new URL(rawUrl)
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

function facilityCategory(type, name = '') {
  const normalized = `${type || ''} ${name || ''}`.toLocaleLowerCase('id-ID')
  if (normalized.includes('bpbd') || normalized.includes('penanggulangan bencana')) {
    return { id: 'bpbd', label: 'BPBD', symbol: '🛡️', color: '#7f1d1d' }
  }
  if (normalized.includes('api') || normalized.includes('damkar') || normalized.includes('pemadam')) {
    return { id: 'fire', label: 'Pemadam kebakaran', symbol: '🚒', color: '#dc2626' }
  }
  if (normalized.includes('rumah sakit') || normalized.includes('rsud') || normalized.includes('hospital')) {
    return { id: 'hospital', label: 'Rumah sakit', symbol: '🏥', color: '#15803d' }
  }
  return { id: 'health', label: 'Fasilitas kesehatan', symbol: '✚', color: '#0f766e' }
}

function facilityIcon(category) {
  return L.divIcon({
    className: 'facility-map-icon',
    html: `<span style="background:${category.color}">${category.symbol}</span>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -14],
  })
}

function polygonGeometry(value) {
  if (typeof value === 'string') {
    try {
      return polygonGeometry(JSON.parse(value))
    } catch {
      return null
    }
  }
  if (!value || typeof value !== 'object') return null
  if (value.type === 'Feature') {
    const geometry = polygonGeometry(value.geometry)
    return geometry ? { ...value, geometry } : null
  }
  if (value.type === 'FeatureCollection') {
    const features = value.features?.filter((feature) => feature?.type === 'Feature')
      .map((feature) => polygonGeometry(feature))
      .filter(Boolean)
    return features?.length ? { type: 'FeatureCollection', features } : null
  }
  if (!['Polygon', 'MultiPolygon'].includes(value.type) || !Array.isArray(value.coordinates)) return null

  const isPosition = (position) => {
    if (!Array.isArray(position) || ![2, 3].includes(position.length)
      || !position.every(Number.isFinite)) return false
    const [longitude, latitude] = position
    return Number.isFinite(longitude) && Number.isFinite(latitude)
      && longitude >= -180 && longitude <= 180 && latitude >= -90 && latitude <= 90
  }
  const isRing = (ring) => Array.isArray(ring) && ring.length >= 4
    && ring.every(isPosition)
    && ring[0][0] === ring[ring.length - 1][0]
    && ring[0][1] === ring[ring.length - 1][1]
  const isPolygon = (polygon) => Array.isArray(polygon) && polygon.length > 0 && polygon.every(isRing)
  const valid = value.type === 'Polygon'
    ? isPolygon(value.coordinates)
    : Array.isArray(value.coordinates) && value.coordinates.length > 0 && value.coordinates.every(isPolygon)
  if (!valid) return null
  return { type: value.type, coordinates: value.coordinates }
}

function sourcedFeature(value, sourceNameValue, sourceUrlValue, displayName) {
  const source = sourceUrl(sourceUrlValue)
  const sourceName = String(sourceNameValue || '').trim()
  const geometry = polygonGeometry(value)
  if (!source || !sourceName || !geometry) return null
  const addDisplayName = (feature) => ({
    ...feature,
    properties: { ...feature.properties, displayName },
  })
  const feature = geometry.type === 'FeatureCollection'
    ? { ...geometry, features: geometry.features.map(addDisplayName) }
    : addDisplayName(geometry.type === 'Feature' ? geometry : { type: 'Feature', properties: {}, geometry })
  return { feature, source, sourceName, displayName }
}

function sourcedRiskFeature(area) {
  const displayName = [area.kelurahan_sumber || area.kelurahan, area.kecamatan_sumber || area.kecamatan]
    .filter(Boolean).join(', ') || 'Wilayah rawan banjir'
  const boundary = sourcedFeature(
    area.geometri_risiko_geojson,
    area.geometri_risiko_sumber_nama,
    area.geometri_risiko_sumber_url,
    displayName,
  )
  const riskSource = sourceUrl(area.sumber_url)
  if (!boundary || !riskSource || !area.sumber_nama) return null
  return { ...boundary, area, riskSource, riskSourceName: area.sumber_nama }
}

function normalizeName(value) {
  return String(value || '').trim().toLocaleLowerCase('id-ID').replace(/[^a-z0-9]/g, '')
}

function matchingBoundary(regions, district, neighborhood) {
  const normalize = normalizeName
  const wantedNeighborhood = normalize(neighborhood)
  const wantedDistrict = normalize(district)
  if (!wantedNeighborhood) return []
  const matches = regions.filter((region) => normalize(region.kelurahan) === wantedNeighborhood
    && (!wantedDistrict || normalize(region.kecamatan) === wantedDistrict))
  return matches.length === 1 ? matches : []
}

function FitMapData({ points, features, focus }) {
  const map = useMap()
  useEffect(() => {
    if (focus?.position) {
      map.flyTo(focus.position, focus.zoom || 14, { duration: 0.6 })
      return
    }
    const focusBounds = focus?.feature ? L.geoJSON(focus.feature).getBounds() : null
    if (focusBounds?.isValid()) {
      map.fitBounds(focusBounds, { padding: [36, 36], maxZoom: 14 })
      return
    }
    const bounds = L.latLngBounds([])
    points.forEach((point) => bounds.extend([point.latitude, point.longitude]))
    features.forEach((feature) => {
      const featureBounds = L.geoJSON(feature).getBounds()
      if (featureBounds.isValid()) bounds.extend(featureBounds)
    })
    if (!bounds.isValid()) return
    if (bounds.getNorthEast().equals(bounds.getSouthWest())) {
      map.setView(bounds.getCenter(), 12)
      return
    }
    map.fitBounds(bounds, { padding: [36, 36], maxZoom: 12 })
  }, [features, focus, map, points])
  return null
}

export default function MapPanel({ events = [], facilities = [], riskAreas = [], regions = [], onViewRisks }) {
  const [layers, setLayers] = useState({
    events: true,
    facilities: true,
    risk: false,
    districts: true,
    neighborhoods: true,
  })
  const [selectedYear, setSelectedYear] = useState('')
  const [selectedDistrict, setSelectedDistrict] = useState('')
  const [selectedNeighborhood, setSelectedNeighborhood] = useState('')
  const [selectedType, setSelectedType] = useState('')
  const [search, setSearch] = useState('')
  const [locationCategory, setLocationCategory] = useState('all')
  const [mapFocus, setMapFocus] = useState(null)
  const [focusMessage, setFocusMessage] = useState('')
  const [administrativeBoundaries, setAdministrativeBoundaries] = useState(null)
  const [boundaryDataError, setBoundaryDataError] = useState('')

  useEffect(() => {
    let active = true
    fetch(`${import.meta.env.BASE_URL}data/pangkalpinang-administrative-boundaries.json`)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json()
      })
      .then((data) => {
        const districtFeatures = data?.districts?.features
        const neighborhoodFeatures = data?.neighborhoods?.features
        if (!Array.isArray(districtFeatures) || !Array.isArray(neighborhoodFeatures)
          || districtFeatures.some((feature) => !polygonGeometry(feature))
          || neighborhoodFeatures.some((feature) => !polygonGeometry(feature))) {
          throw new Error('Format polygon administrasi tidak valid.')
        }
        if (active) setAdministrativeBoundaries(data)
      })
      .catch((loadError) => {
        if (active) setBoundaryDataError(loadError.message)
      })
    return () => { active = false }
  }, [])

  const administrativeMetadata = administrativeBoundaries?.metadata
  const neighborhoodSourceName = administrativeMetadata
    ? `${administrativeMetadata.organization} · ${administrativeMetadata.dataset} kelurahan · edisi ${administrativeMetadata.edition}`
    : ''
  const districtSourceName = administrativeMetadata
    ? `${administrativeMetadata.organization} · ${administrativeMetadata.dataset} kecamatan · edisi ${administrativeMetadata.edition}`
    : ''
  const officialNeighborhoodFeatures = administrativeBoundaries?.neighborhoods?.features || EMPTY_FEATURES
  const officialDistrictFeatures = administrativeBoundaries?.districts?.features || EMPTY_FEATURES
  const mapRegions = useMemo(() => {
    const officialByName = new Map(officialNeighborhoodFeatures.map((feature) => {
      const properties = feature.properties || {}
      return [`${normalizeName(properties.WADMKC)}|${normalizeName(properties.WADMKD)}`, feature]
    }))
    return regions.map((region) => {
      const feature = officialByName.get(`${normalizeName(region.kecamatan)}|${normalizeName(region.kelurahan)}`)
      const hasSourcedGeometry = region.geometri_geojson
        && region.geometri_sumber_nama
        && sourceUrl(region.geometri_sumber_url)
      if (hasSourcedGeometry || !feature) return region
      return {
        ...region,
        geometri_geojson: feature,
        geometri_sumber_nama: neighborhoodSourceName,
        geometri_sumber_url: administrativeMetadata?.sourceUrls?.neighborhoods,
      }
    })
  }, [administrativeMetadata, neighborhoodSourceName, officialNeighborhoodFeatures, regions])

  const availableYears = useMemo(() => [...new Set(events.map((event) => dateYear(event.tanggal_kejadian)).filter(Boolean))]
    .sort((left, right) => right.localeCompare(left)), [events])
  const availableDistricts = useMemo(() => [...new Map([
    ...events.map((event) => event.kecamatan),
    ...riskAreas.map((area) => area.kecamatan_sumber || area.kecamatan),
    ...mapRegions.map((region) => region.kecamatan),
    ...officialDistrictFeatures.map((feature) => feature.properties?.WADMKC),
  ].filter(Boolean).map((district) => [normalizeName(district), district])).values()]
    .sort((left, right) => left.localeCompare(right, 'id')), [events, mapRegions, officialDistrictFeatures, riskAreas])
  const districtEvents = selectedDistrict
    ? events.filter((event) => normalizeName(event.kecamatan) === normalizeName(selectedDistrict))
    : events
  const availableNeighborhoods = useMemo(() => [...new Set([
    ...districtEvents.map((event) => event.kelurahan),
    ...riskAreas.filter((area) => !selectedDistrict || normalizeName(area.kecamatan_sumber || area.kecamatan) === normalizeName(selectedDistrict))
      .map((area) => area.kelurahan_sumber || area.kelurahan),
    ...mapRegions.filter((region) => !selectedDistrict || normalizeName(region.kecamatan) === normalizeName(selectedDistrict))
      .map((region) => region.kelurahan),
    ...officialNeighborhoodFeatures
      .filter((feature) => !selectedDistrict || normalizeName(feature.properties?.WADMKC) === normalizeName(selectedDistrict))
      .map((feature) => feature.properties?.WADMKD),
  ].filter(Boolean))].sort((left, right) => left.localeCompare(right, 'id')), [districtEvents, mapRegions, officialNeighborhoodFeatures, riskAreas, selectedDistrict])
  const availableTypes = useMemo(() => [...new Set(events.map((event) => event.jenis_kejadian).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right, 'id')), [events])
  const filteredEvents = useMemo(() => events.filter((event) => {
    if (selectedYear && dateYear(event.tanggal_kejadian) !== selectedYear) return false
    if (selectedType && event.jenis_kejadian !== selectedType) return false
    const locations = event.lokasi_terdampak || []
    if (selectedDistrict && normalizeName(event.kecamatan) !== normalizeName(selectedDistrict)
      && !locations.some((location) => normalizeName(location.kecamatan) === normalizeName(selectedDistrict))) return false
    if (selectedNeighborhood && normalizeName(event.kelurahan) !== normalizeName(selectedNeighborhood)
      && !locations.some((location) => normalizeName(location.kelurahan || location.nama_lokasi) === normalizeName(selectedNeighborhood))) return false
    return true
  }), [events, selectedDistrict, selectedNeighborhood, selectedType, selectedYear])

  const incidentPoints = useMemo(() => filteredEvents.flatMap((event) => {
    const eventPoints = []
    const seenCoordinates = new Set()
    const common = {
      eventId: event.id_kejadian,
      date: event.tanggal_kejadian,
      title: event.jenis_kejadian || 'Kejadian banjir',
      district: event.kecamatan,
      neighborhood: event.kelurahan,
      locationStatus: event.status_lokasi || event.ketepatan_lokasi,
      coordinateSource: event.sumber_koordinat,
      sources: event.sumber_laporan || [],
      sourceData: event.sumber_data,
      waterHeight: event.tinggi_air_cm,
      impact: event.dampak,
      eventStatus: event.status_kejadian,
    }
    if (validCoordinate(event)) {
      eventPoints.push({
        ...common,
        id: `event-${event.id_kejadian}`,
        latitude: Number(event.latitude),
        longitude: Number(event.longitude),
        location: null,
      })
      seenCoordinates.add(`${event.longitude},${event.latitude}`)
    }
    for (const location of event.lokasi_terdampak || []) {
      if (!validCoordinate(location)) continue
      const coordinate = `${location.longitude},${location.latitude}`
      if (seenCoordinates.has(coordinate)) continue
      seenCoordinates.add(coordinate)
      eventPoints.push({
        ...common,
        id: `event-${event.id_kejadian}-location-${location.id_lokasi}`,
        latitude: Number(location.latitude),
        longitude: Number(location.longitude),
        location,
        locationStatus: location.status_lokasi || location.ketepatan_lokasi,
        coordinateSource: location.sumber_koordinat,
      })
    }
    return eventPoints
  }), [filteredEvents])

  const approximateAreas = useMemo(() => {
    const areas = []
    for (const event of filteredEvents) {
      const eventHasExactPoint = validCoordinate(event)
        || (event.lokasi_terdampak || []).some(validCoordinate)
      if (!eventHasExactPoint) {
        const eventRegion = event.geometri_geojson
          ? {
            geometri_geojson: event.geometri_geojson,
            geometri_sumber_nama: event.geometri_sumber_nama,
            geometri_sumber_url: event.geometri_sumber_url,
            id_wilayah: event.id_wilayah_geometri || event.id_wilayah,
            kelurahan: event.kelurahan,
            kecamatan: event.kecamatan,
          }
          : matchingBoundary(mapRegions, event.kecamatan, event.kelurahan)[0]
        const specificBoundary = eventRegion && sourcedFeature(
          eventRegion.geometri_geojson,
          eventRegion.geometri_sumber_nama,
          eventRegion.geometri_sumber_url,
          [eventRegion.kelurahan, eventRegion.kecamatan].filter(Boolean).join(', '),
        )
        if (specificBoundary) {
          areas.push({
            ...specificBoundary,
            id: `event-area-${event.id_kejadian}-${eventRegion.id_wilayah || 'region'}`,
            event,
            location: null,
            areaLevel: 'kelurahan',
          })
        }
      }
      for (const location of event.lokasi_terdampak || []) {
        if (validCoordinate(location)) continue
        const matched = (location.geometri_geojson ? null
          : (location.id_wilayah
            ? mapRegions.find((region) => Number(region.id_wilayah) === Number(location.id_wilayah))
            : location.jenis_lokasi === 'kelurahan'
              ? matchingBoundary(mapRegions, location.kecamatan || event.kecamatan, location.kelurahan || location.nama_lokasi)[0]
              : null))
        const geometry = location.geometri_geojson || matched?.geometri_geojson
        if (!geometry) continue
        const area = sourcedFeature(
          geometry,
          location.geometri_sumber_nama || matched?.geometri_sumber_nama,
          location.geometri_sumber_url || matched?.geometri_sumber_url,
          [location.kelurahan || location.nama_lokasi, location.kecamatan].filter(Boolean).join(', '),
        )
        if (!area) continue
        areas.push({
          ...area,
          id: `event-area-${event.id_kejadian}-${location.id_wilayah_geometri || location.id_wilayah || matched?.id_wilayah || location.id_lokasi}`,
          event,
          location,
          areaLevel: 'kelurahan',
        })
      }
    }
    return [...new Map(areas.map((area) => [area.id, area])).values()]
  }, [filteredEvents, mapRegions])

  const filteredRiskAreas = useMemo(() => riskAreas.filter((area) => (
      (!selectedDistrict || normalizeName(area.kecamatan_sumber || area.kecamatan) === normalizeName(selectedDistrict))
        && (!selectedNeighborhood || normalizeName(area.kelurahan_sumber || area.kelurahan) === normalizeName(selectedNeighborhood))
  )), [riskAreas, selectedDistrict, selectedNeighborhood])
  const riskFeatures = useMemo(() => {
    const features = filteredRiskAreas.map(sourcedRiskFeature).filter(Boolean)
    return [...new Map(features.map((item) => [
      item.area.id_wilayah || item.area.id_wilayah_geometri || item.area.id_rawan,
      item,
    ])).values()]
  }, [filteredRiskAreas])
  const boundaryFeatures = useMemo(() => {
    if (officialNeighborhoodFeatures.length) {
      const regionsByName = new Map(mapRegions.map((region) => [
        `${normalizeName(region.kecamatan)}|${normalizeName(region.kelurahan)}`,
        region,
      ]))
      return officialNeighborhoodFeatures.filter((feature) => (
        (!selectedDistrict || normalizeName(feature.properties?.WADMKC) === normalizeName(selectedDistrict))
        && (!selectedNeighborhood || normalizeName(feature.properties?.WADMKD) === normalizeName(selectedNeighborhood))
      )).map((feature) => {
        const properties = feature.properties || {}
        const region = regionsByName.get(`${normalizeName(properties.WADMKC)}|${normalizeName(properties.WADMKD)}`)
        const displayName = `${properties.WADMKD}, ${properties.WADMKC}`
        const geometry = sourcedFeature(
          region?.geometri_geojson,
          region?.geometri_sumber_nama,
          region?.geometri_sumber_url,
          displayName,
        ) || sourcedFeature(
          feature,
          neighborhoodSourceName,
          administrativeMetadata?.sourceUrls?.neighborhoods,
          displayName,
        )
        if (!geometry) return null
        const regionEvents = region ? events.filter((event) => (
          Number(event.id_wilayah) === Number(region.id_wilayah)
          || (normalizeName(event.kecamatan) === normalizeName(region.kecamatan)
            && normalizeName(event.kelurahan) === normalizeName(region.kelurahan))
          || (event.lokasi_terdampak || []).some((location) => (
            Number(location.id_wilayah) === Number(region.id_wilayah)
            || (normalizeName(location.kecamatan || event.kecamatan) === normalizeName(region.kecamatan)
              && normalizeName(location.kelurahan || location.nama_lokasi) === normalizeName(region.kelurahan))
          ))
        )) : null
        return {
          ...geometry,
          id: `boundary-${normalizeName(properties.WADMKC)}-${normalizeName(properties.WADMKD)}`,
          region: region || { kelurahan: properties.WADMKD, kecamatan: properties.WADMKC },
          regionEvents,
          linkedToDatabase: Boolean(region),
        }
      }).filter(Boolean)
    }

    return mapRegions.filter((region) => (
      (!selectedDistrict || normalizeName(region.kecamatan) === normalizeName(selectedDistrict))
      && (!selectedNeighborhood || normalizeName(region.kelurahan) === normalizeName(selectedNeighborhood))
    )).map((region) => {
      const geometry = sourcedFeature(
        region.geometri_geojson,
        region.geometri_sumber_nama,
        region.geometri_sumber_url,
        `${region.kelurahan}, ${region.kecamatan}`,
      )
      if (!geometry) return null
      const regionEvents = events.filter((event) => (
        Number(event.id_wilayah) === Number(region.id_wilayah)
        || (normalizeName(event.kecamatan) === normalizeName(region.kecamatan)
          && normalizeName(event.kelurahan) === normalizeName(region.kelurahan))
        || (event.lokasi_terdampak || []).some((location) => (
          Number(location.id_wilayah) === Number(region.id_wilayah)
          || (normalizeName(location.kecamatan || event.kecamatan) === normalizeName(region.kecamatan)
            && normalizeName(location.kelurahan || location.nama_lokasi) === normalizeName(region.kelurahan))
        ))
      ))
      return { ...geometry, region, regionEvents, linkedToDatabase: true }
    }).filter(Boolean)
  }, [administrativeMetadata, events, mapRegions, neighborhoodSourceName, officialNeighborhoodFeatures, selectedDistrict, selectedNeighborhood])
  const unmatchedSourceNeighborhoodFeatures = officialNeighborhoodFeatures.filter((feature) => !mapRegions.some((region) => (
    normalizeName(region.kecamatan) === normalizeName(feature.properties?.WADMKC)
    && normalizeName(region.kelurahan) === normalizeName(feature.properties?.WADMKD)
  )))
  const visiblePoints = useMemo(() => [
    ...(layers.events ? incidentPoints.map((point) => ({ ...point, category: 'event' })) : []),
    ...(layers.facilities ? facilities.filter(validCoordinate).map((facility) => ({
      id: `facility-${facility.id_fasilitas}`,
      latitude: Number(facility.latitude),
      longitude: Number(facility.longitude),
      category: 'facility',
      title: facility.nama_fasilitas,
      detail: facility.jenis_fasilitas,
      address: facility.alamat,
      facilityType: facilityCategory(facility.jenis_fasilitas, facility.nama_fasilitas),
      locationStatus: facility.status_lokasi || facility.ketepatan_lokasi,
      coordinateSource: facility.sumber_koordinat,
      source: facility.sumber_data,
      contact: facility.kontak,
      capacity: facility.kapasitas,
      availability: facility.status_ketersediaan,
      description: facility.deskripsi_fasilitas,
    })) : []),
  ], [facilities, incidentPoints, layers.events, layers.facilities])
  const visibleEventAreas = useMemo(
    () => layers.events ? approximateAreas : [],
    [approximateAreas, layers.events],
  )
  const visibleRiskFeatures = useMemo(
    () => layers.risk ? riskFeatures : [],
    [layers.risk, riskFeatures],
  )
  const visibleBoundaryFeatures = useMemo(
    () => layers.neighborhoods ? boundaryFeatures : [],
    [boundaryFeatures, layers.neighborhoods],
  )
  const districtNames = useMemo(() => {
    const officialNames = officialDistrictFeatures.map((feature) => feature.properties?.WADMKC).filter(Boolean)
    if (officialNames.length) return officialNames.sort((left, right) => left.localeCompare(right, 'id'))
    return [...new Map(mapRegions
      .filter((region) => region.kecamatan)
      .map((region) => [normalizeName(region.kecamatan), region.kecamatan])).values()]
      .sort((left, right) => left.localeCompare(right, 'id'))
  }, [mapRegions, officialDistrictFeatures])
  const districtBoundaryFeatures = useMemo(() => officialDistrictFeatures.map((sourceFeature) => {
    const district = sourceFeature.properties?.WADMKC
    const geometry = sourcedFeature(
      sourceFeature,
      districtSourceName,
      administrativeMetadata?.sourceUrls?.districts,
      `Kecamatan ${district}`,
    )
    return geometry ? { ...geometry, district } : null
  }).filter(Boolean), [administrativeMetadata, districtSourceName, officialDistrictFeatures])
  const visibleDistrictFeatures = useMemo(
    () => layers.districts ? districtBoundaryFeatures : [],
    [districtBoundaryFeatures, layers.districts],
  )
  const activeBoundaryFeatures = useMemo(
    () => [...visibleDistrictFeatures, ...visibleBoundaryFeatures],
    [visibleBoundaryFeatures, visibleDistrictFeatures],
  )
  const showMap = visiblePoints.length > 0 || visibleEventAreas.length > 0
    || visibleRiskFeatures.length > 0 || activeBoundaryFeatures.length > 0
  const eventsWithExactLocation = new Set(incidentPoints.map((point) => point.eventId)).size
  const eventsWithApproximateArea = new Set(approximateAreas.map((area) => area.event.id_kejadian)).size
  const eventsInYear = filteredEvents
  const eventsWithoutGeography = eventsInYear.filter((event) => {
    const hasExactPoint = validCoordinate(event) || (event.lokasi_terdampak || []).some(validCoordinate)
    const hasApproximateArea = approximateAreas.some((area) => area.event.id_kejadian === event.id_kejadian)
    return !hasExactPoint && !hasApproximateArea
  }).length
  const facilitiesWithCoordinates = facilities.filter(validCoordinate).length
  const facilityCounts = useMemo(() => facilities.reduce((counts, facility) => {
    const category = facilityCategory(facility.jenis_fasilitas, facility.nama_fasilitas).id
    counts[category] = (counts[category] || 0) + 1
    return counts
  }, {}), [facilities])
  const riskFeaturesBeforeDedupe = filteredRiskAreas.map(sourcedRiskFeature).filter(Boolean).length
  const boundaryRegionsWithGeometry = boundaryFeatures.length
  const linkedBoundaryRegions = boundaryFeatures.filter((boundary) => boundary.linkedToDatabase).length
  const eventsByRegion = (district, neighborhood) => filteredEvents.filter((event) => (
    (!district || normalizeName(event.kecamatan) === normalizeName(district)
      || (event.lokasi_terdampak || []).some((location) => normalizeName(location.kecamatan) === normalizeName(district)))
    && (!neighborhood || normalizeName(event.kelurahan) === normalizeName(neighborhood)
      || (event.lokasi_terdampak || []).some((location) => normalizeName(location.kelurahan || location.nama_lokasi) === normalizeName(neighborhood)))
  ))
  const regionTarget = (region) => {
    const geometry = sourcedFeature(
      region.geometri_geojson,
      region.geometri_sumber_nama,
      region.geometri_sumber_url,
      `${region.kelurahan}, ${region.kecamatan}`,
    )
    return geometry ? { feature: geometry.feature } : null
  }
  const eventTarget = (event) => {
    const location = [event, ...(event.lokasi_terdampak || [])].find(validCoordinate)
    if (location) return { position: [Number(location.latitude), Number(location.longitude)] }
    const impactArea = approximateAreas.find((area) => area.event.id_kejadian === event.id_kejadian)
    if (impactArea) return { feature: impactArea.feature }
    const region = matchingBoundary(
      mapRegions,
      event.kecamatan || event.lokasi_terdampak?.[0]?.kecamatan,
      event.kelurahan || event.lokasi_terdampak?.[0]?.kelurahan || event.lokasi_terdampak?.[0]?.nama_lokasi,
    )[0]
    return region ? regionTarget(region) : null
  }
  const districtTargets = districtNames.map((district) => {
    const feature = districtBoundaryFeatures.find((boundary) => normalizeName(boundary.district) === normalizeName(district))?.feature
    return {
      district,
      feature: feature || null,
    }
  })
  const allLocationItems = [
    ...filteredEvents.map((event) => {
      const target = eventTarget(event)
      const coordinate = [event, ...(event.lokasi_terdampak || [])].find(validCoordinate)
      const locationStatus = coordinate?.status_lokasi || coordinate?.ketepatan_lokasi || event.status_lokasi || event.ketepatan_lokasi
      return {
        id: `event-${event.id_kejadian}`,
        category: 'events',
        title: event.jenis_kejadian || 'Kejadian banjir',
        detail: `${formatDate(event.tanggal_kejadian)} · ${[
          event.lokasi_terdampak?.[0]?.kelurahan || event.lokasi_terdampak?.[0]?.nama_lokasi || event.kelurahan,
          event.kecamatan || event.lokasi_terdampak?.[0]?.kecamatan,
        ].filter(Boolean).join(', ') || 'Wilayah belum tercatat'}`,
        sourceUrl: sourceUrl(event.sumber_laporan?.[0]?.sumber_url || event.sumber_data),
        status: coordinate
          ? `Koordinat valid · ${(locationStatus || 'belum_terverifikasi').replaceAll('_', ' ')}`
          : target ? 'Polygon kelurahan perkiraan' : 'Belum dapat dipetakan',
        target,
      }
    }),
    ...facilities.map((facility) => {
      const category = facilityCategory(facility.jenis_fasilitas, facility.nama_fasilitas)
      return {
        id: `facility-${facility.id_fasilitas}`,
        category: category.id,
        title: facility.nama_fasilitas,
        detail: `${category.label} · ${facility.jenis_fasilitas}`,
        sourceUrl: sourceUrl(facility.sumber_data),
        status: validCoordinate(facility)
          ? `Koordinat valid · ${(facility.status_lokasi || facility.ketepatan_lokasi || 'belum_terverifikasi').replaceAll('_', ' ')}`
          : 'Belum memiliki koordinat',
        target: validCoordinate(facility)
          ? { position: [Number(facility.latitude), Number(facility.longitude)] }
          : null,
      }
    }),
    ...filteredRiskAreas.map((area) => {
      const feature = sourcedRiskFeature(area)
      return {
        id: `risk-${area.id_rawan}`,
        category: 'risk',
        title: `${area.kelurahan_sumber || area.kelurahan}, ${area.kecamatan_sumber || area.kecamatan}`,
        detail: area.kategori || area.catatan_pemetaan || area.sumber_nama,
        sourceUrl: sourceUrl(area.sumber_url),
        status: feature ? 'Polygon risiko tersedia' : 'Polygon risiko belum tersedia',
        target: feature ? { feature: feature.feature } : null,
      }
    }),
    ...districtTargets.map(({ district, feature }) => ({
      id: `district-${normalizeName(district)}`,
      category: 'administration',
      title: `Kecamatan ${district}`,
      detail: `${eventsByRegion(district, '').length} kejadian tercatat · ${feature ? 'cakupan kelurahan dapat dizoom' : 'polygon kecamatan belum tersedia'}`,
      status: feature ? 'Geometri anak wilayah tersedia' : 'Polygon kecamatan belum tersedia',
      target: feature ? { feature } : null,
    })),
    ...mapRegions.map((region) => {
      const geometry = regionTarget(region)
      return {
        id: `neighborhood-${region.id_wilayah}`,
        category: 'administration',
        title: `${region.kelurahan}, ${region.kecamatan}`,
        detail: `${eventsByRegion(region.kecamatan, region.kelurahan).length} kejadian tercatat`,
        status: geometry ? 'Polygon kelurahan BIG tersedia' : 'Nama batas BIG belum cocok dengan data wilayah',
        target: geometry,
      }
    }),
    ...unmatchedSourceNeighborhoodFeatures.map((feature) => {
      const properties = feature.properties || {}
      const boundary = sourcedFeature(
        feature,
        neighborhoodSourceName,
        administrativeMetadata?.sourceUrls?.neighborhoods,
        `${properties.WADMKD}, ${properties.WADMKC}`,
      )
      return {
        id: `neighborhood-source-${normalizeName(properties.WADMKC)}-${normalizeName(properties.WADMKD)}`,
        category: 'administration',
        title: `${properties.WADMKD}, ${properties.WADMKC}`,
        detail: 'Nama pada batas BIG belum cocok dengan data wilayah lokal',
        sourceUrl: sourceUrl(administrativeMetadata?.sourceUrls?.neighborhoods),
        status: 'Polygon BIG tersedia · belum dipadankan',
        target: boundary ? { feature: boundary.feature } : null,
      }
    }),
  ]
  const categoryOptions = [
    ['all', 'Semua kategori'],
    ['events', 'Kejadian banjir'],
    ['bpbd', 'BPBD'],
    ['fire', 'Pemadam kebakaran'],
    ['hospital', 'Rumah sakit'],
    ['health', 'Fasilitas kesehatan lainnya'],
    ['risk', 'Wilayah rawan banjir'],
    ['administration', 'Batas administrasi'],
  ]
  const searchTerm = normalizeName(search)
  const locationItems = allLocationItems.filter((item) => (
    (locationCategory === 'all' || item.category === locationCategory)
    && (!searchTerm || normalizeName(`${item.title} ${item.detail} ${item.status}`).includes(searchTerm))
  ))
  const riskLayerMessage = riskFeatures.length
    ? `${riskFeatures.length} polygon kerawanan dengan sumber spasial tersendiri ditampilkan.`
    : 'Data memuat daftar wilayah rawan, tetapi belum ada polygon kerawanan tersendiri. Batas kelurahan tidak dipakai sebagai polygon risiko.'
  const mapFeatures = useMemo(() => [
    ...visibleEventAreas.map((area) => area.feature),
    ...visibleRiskFeatures.map((area) => area.feature),
    ...activeBoundaryFeatures.map((area) => area.feature),
  ], [activeBoundaryFeatures, visibleEventAreas, visibleRiskFeatures])

  return (
    <div className="map-panel">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
        <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500"><Layers3 size={15} /> Layer:</span>
        <LayerButton active={layers.events} color="bg-red-500" onClick={() => setLayers((value) => ({ ...value, events: !value.events }))}>Kejadian aktual</LayerButton>
        <LayerButton active={layers.facilities} color="bg-emerald-700" onClick={() => setLayers((value) => ({ ...value, facilities: !value.facilities }))}>Fasilitas</LayerButton>
        <LayerButton active={layers.risk} color="bg-amber-500" onClick={() => setLayers((value) => ({ ...value, risk: !value.risk }))}>Wilayah rawan ({riskAreas.length})</LayerButton>
        <LayerButton active={layers.districts} color="bg-amber-900" onClick={() => setLayers((value) => ({ ...value, districts: !value.districts }))}>Batas kecamatan ({officialDistrictFeatures.length || districtNames.length})</LayerButton>
        <LayerButton active={layers.neighborhoods} color="bg-blue-300" onClick={() => setLayers((value) => ({ ...value, neighborhoods: !value.neighborhoods }))}>Batas kelurahan ({officialNeighborhoodFeatures.length || regions.length})</LayerButton>
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
          Tahun
          <select aria-label="Filter tahun kejadian pada peta" className="field-control min-h-9 w-auto py-1 text-xs" value={selectedYear} onChange={(event) => setSelectedYear(event.target.value)}>
            <option value="">Semua</option>
            {availableYears.map((year) => <option key={year} value={year}>{year}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
          Kecamatan
          <select aria-label="Filter kecamatan pada peta" className="field-control min-h-9 w-auto py-1 text-xs" value={selectedDistrict} onChange={(event) => { setSelectedDistrict(event.target.value); setSelectedNeighborhood('') }}>
            <option value="">Semua</option>
            {availableDistricts.map((district) => <option key={district}>{district}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
          Kelurahan
          <select aria-label="Filter kelurahan pada peta" className="field-control min-h-9 w-auto py-1 text-xs" value={selectedNeighborhood} onChange={(event) => setSelectedNeighborhood(event.target.value)}>
            <option value="">Semua</option>
            {availableNeighborhoods.map((neighborhood) => <option key={neighborhood}>{neighborhood}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
          Jenis
          <select aria-label="Filter jenis kejadian pada peta" className="field-control min-h-9 w-auto py-1 text-xs" value={selectedType} onChange={(event) => setSelectedType(event.target.value)}>
            <option value="">Semua</option>
            {availableTypes.map((type) => <option key={type}>{type}</option>)}
          </select>
        </label>
      </div>
      {layers.risk && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <span>{riskLayerMessage}</span>
          {onViewRisks && <button type="button" onClick={onViewRisks} className="font-bold underline">Lihat daftar wilayah</button>}
        </div>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-2 border-b border-slate-100 bg-white px-4 py-3 text-xs text-slate-700" aria-label="Legenda peta">
        <span className="inline-flex items-center gap-2"><span className="map-legend-event" />Kejadian banjir</span>
        <span className="inline-flex items-center gap-2"><span className="map-legend-facility map-legend-bpbd">🛡️</span>BPBD</span>
        <span className="inline-flex items-center gap-2"><span className="map-legend-facility map-legend-fire">🚒</span>Pemadam kebakaran</span>
        <span className="inline-flex items-center gap-2"><span className="map-legend-facility map-legend-hospital">🏥</span>Rumah sakit</span>
        <span className="inline-flex items-center gap-2"><span className="map-legend-facility map-legend-health">✚</span>Fasilitas kesehatan lainnya</span>
        <span className="inline-flex items-center gap-2"><span className="map-legend-risk" />Wilayah rawan</span>
        <span className="inline-flex items-center gap-2"><span className="map-legend-boundary map-legend-district" />Batas kecamatan</span>
        <span className="inline-flex items-center gap-2"><span className="map-legend-boundary map-legend-neighborhood" />Batas kelurahan</span>
      </div>
      <div className="grid gap-2 border-b border-slate-100 bg-[#faf8f6] px-4 py-3 text-xs text-slate-700 sm:grid-cols-2 xl:grid-cols-3">
        <p><strong>Kejadian:</strong> {layers.events ? `${eventsWithExactLocation + eventsWithApproximateArea} dari ${filteredEvents.length} dapat dipetakan · ${incidentPoints.length} marker · ${approximateAreas.length} area perkiraan` : 'layer dimatikan'} <span className="text-slate-500">({eventsWithoutGeography} belum dapat dipetakan)</span></p>
        <p><strong>Fasilitas:</strong> {layers.facilities ? `${facilitiesWithCoordinates} dari ${facilities.length} dengan koordinat valid · ${facilities.length - facilitiesWithCoordinates} belum berkoordinat` : 'layer dimatikan'} <span className="text-slate-500">({facilityCounts.bpbd || 0} BPBD, {facilityCounts.fire || 0} damkar, {(facilityCounts.hospital || 0) + (facilityCounts.health || 0)} kesehatan)</span></p>
        <p><strong>Wilayah rawan:</strong> {layers.risk ? `${riskFeatures.length} polygon dari ${riskAreas.length} catatan` : 'layer dimatikan'} <span className="text-slate-500">({riskAreas.length - riskFeaturesBeforeDedupe} belum memiliki polygon risiko)</span></p>
        <p><strong>Batas kecamatan:</strong> {visibleDistrictFeatures.length} dari {officialDistrictFeatures.length || districtNames.length} polygon bersumber tersedia.</p>
        <p><strong>Batas kelurahan:</strong> {layers.neighborhoods ? `${boundaryRegionsWithGeometry} dari ${officialNeighborhoodFeatures.length || regions.length} polygon BIG tersedia · ${linkedBoundaryRegions} cocok ke data lokal.` : 'layer dimatikan'}</p>
        {unmatchedSourceNeighborhoodFeatures.length > 0 && <p className="text-amber-900">Nama batas BIG yang belum cocok: {unmatchedSourceNeighborhoodFeatures.map((feature) => feature.properties?.WADMKD).join(', ')}. Catatan lokal tidak dipadankan otomatis.</p>}
        {eventsWithoutGeography > 0 && <p className="text-amber-900">{eventsWithoutGeography} kejadian belum memiliki titik atau polygon batas yang cocok. Semua tetap tersedia dalam daftar.</p>}
        {boundaryDataError && <p role="alert" className="text-amber-900">Gagal memuat batas administrasi BIG: {boundaryDataError}</p>}
        {!districtBoundaryFeatures.length && !boundaryDataError && <p className="text-amber-900">Polygon kecamatan belum tersedia; batas kecamatan tidak dibuat dari titik pusat atau perkiraan.</p>}
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-0 lg:grid-cols-[minmax(0,1.8fr)_minmax(290px,0.9fr)]">
        <div className="min-w-0 border-b border-slate-200 lg:border-b-0 lg:border-r">
          {showMap ? (
            <div className="map-frame interactive-map-frame">
              <MapContainer center={[-2.129, 106.109]} zoom={12} scrollWheelZoom className="map-canvas" aria-label="Peta lokasi kejadian, wilayah rawan, fasilitas, dan batas administrasi">
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <FitMapData points={visiblePoints} features={mapFeatures} focus={mapFocus} />
                {visibleDistrictFeatures.map(({ feature, source, sourceName, district }) => (
                  <GeoJSON
                    key={`district-${normalizeName(district)}`}
                    data={feature}
                    style={{ color: '#432f2e', fillColor: '#432f2e', fillOpacity: 0.03, weight: 2.5 }}
                  >
                    <Popup>
                      <strong>Kecamatan {district}</strong><br />
                      <span>{eventsByRegion(district, '').length} kejadian tercatat.</span><br />
                      <small>Sumber geometri: {sourceName}</small><br />
                      <a href={source} target="_blank" rel="noreferrer">Buka sumber GeoJSON</a>
                    </Popup>
                  </GeoJSON>
                ))}
                {visibleBoundaryFeatures.map(({ id, feature, source, sourceName, displayName, region, regionEvents, linkedToDatabase }) => (
                  <GeoJSON
                    key={id || `boundary-${displayName}`}
                    data={feature}
                    style={{ color: '#587387', fillColor: '#c4dae8', fillOpacity: 0.06, weight: 1.4 }}
                  >
                    <Popup>
                      <strong>{region.kelurahan}, {region.kecamatan}</strong><br />
                      {linkedToDatabase
                        ? <span>{regionEvents.length} kejadian tercatat.</span>
                        : <span>Nama polygon BIG belum cocok dengan data wilayah lokal; kejadian belum dapat dipadankan.</span>}
                      {(regionEvents || []).slice(0, 5).map((event) => (
                        <Fragment key={event.id_kejadian}>
                          <br /><small>{formatDate(event.tanggal_kejadian)} · {event.jenis_kejadian}</small>
                        </Fragment>
                      ))}
                      {(regionEvents || []).length > 5 && <><br /><small>dan {regionEvents.length - 5} kejadian lainnya</small></>}
                      <br /><small>Sumber geometri: {sourceName}</small><br />
                      <a href={source} target="_blank" rel="noreferrer">Buka sumber GeoJSON</a>
                    </Popup>
                  </GeoJSON>
                ))}
                {visibleEventAreas.map(({ id, event, location, feature, source, sourceName, displayName }) => {
                  const report = event.sumber_laporan?.find((item) => sourceUrl(item.sumber_url))
                  return (
                    <GeoJSON
                      key={id}
                      data={feature}
                      style={{ color: '#b91c1c', fillColor: '#ef4444', fillOpacity: 0.18, weight: 2, dashArray: '5 4' }}
                    >
                      <Popup>
                        <strong>{displayName || 'Wilayah terdampak'}</strong><br />
                        <strong>Area kelurahan perkiraan, bukan titik persis</strong><br />
                        <span>{formatDate(event.tanggal_kejadian)} · {event.jenis_kejadian}</span><br />
                        <span>Kecamatan: {location?.kecamatan || event.kecamatan || 'Belum tercatat'}</span><br />
                        <span>Kelurahan: {location?.kelurahan || location?.nama_lokasi || event.kelurahan || 'Belum tercatat'}</span><br />
                        {report && <><small>Sumber kejadian: {report.sumber_nama}</small><br /><a href={sourceUrl(report.sumber_url)} target="_blank" rel="noreferrer">Buka laporan kejadian</a><br /></>}
                        <small>Batas wilayah: {sourceName}</small><br />
                        <a href={source} target="_blank" rel="noreferrer">Buka sumber geometri</a>
                        {location?.catatan && <><br /><small>{location.catatan}</small></>}
                      </Popup>
                    </GeoJSON>
                  )
                })}
                {visibleRiskFeatures.map(({ area, feature, source, sourceName, displayName, riskSource, riskSourceName }) => (
                  <GeoJSON
                    key={`risk-${area.id_rawan}`}
                    data={feature}
                    style={{ color: '#b45309', fillColor: '#f59e0b', fillOpacity: 0.3, weight: 2 }}
                  >
                    <Popup>
                      <strong>{displayName}</strong><br />
                      <span>Kategori: {area.kategori || 'Belum dicantumkan sumber'}</span><br />
                      <small>Sumber kajian kerawanan: {riskSourceName}</small><br />
                      <a href={riskSource} target="_blank" rel="noreferrer">Buka kajian kerawanan</a><br />
                      <small>Sumber polygon: {sourceName}</small><br />
                      <a href={source} target="_blank" rel="noreferrer">Buka sumber GeoJSON</a>
                    </Popup>
                  </GeoJSON>
                ))}
                {visiblePoints.map((point) => {
                  if (point.category === 'facility') {
                    return (
                      <Marker key={point.id} position={[point.latitude, point.longitude]} icon={facilityIcon(point.facilityType)} title={point.title}>
                        <Tooltip className="map-tooltip-label" direction="top" offset={[0, -13]} permanent>{point.title}</Tooltip>
                        <Popup>
                          <strong>{point.title}</strong><br />
                          <span>{point.facilityType.label}</span>
                          {point.detail && <><br /><span>{point.detail}</span></>}
                          {point.address && <><br /><span>{point.address}</span></>}
                          {point.contact && <><br /><span>Kontak: {point.contact}</span></>}
                          {point.capacity !== null && point.capacity !== undefined && <><br /><span>Kapasitas: {point.capacity}</span></>}
                          {point.availability && <><br /><span>Ketersediaan: {point.availability.replaceAll('_', ' ')}</span></>}
                          {point.description && <><br /><span>{point.description}</span></>}
                          {point.locationStatus && <><br /><small>Status lokasi: {point.locationStatus.replaceAll('_', ' ')}</small></>}
                          {point.source && <><br /><small>Sumber data: {point.source}</small></>}
                          {point.coordinateSource && <><br /><small>Sumber koordinat: {point.coordinateSource}</small></>}
                        </Popup>
                      </Marker>
                    )
                  }
                  const location = point.location
                  const source = point.sources.find((item) => sourceUrl(item.sumber_url))
                  const eventSource = sourceUrl(source?.sumber_url || point.sourceData)
                  return (
                    <CircleMarker
                      key={point.id}
                      center={[point.latitude, point.longitude]}
                      radius={9}
                      pathOptions={{ color: '#7f1d1d', fillColor: '#ef4444', fillOpacity: 0.92, weight: 2 }}
                    >
                      <Tooltip className="map-tooltip-label" direction="top" offset={[0, -8]} permanent>{point.title} · {formatDate(point.date)}</Tooltip>
                      <Popup>
                        <strong>{point.title}</strong><br />
                        <span>Tanggal: {formatDate(point.date)}</span><br />
                        <span>Kecamatan: {location?.kecamatan || point.district || 'Belum tercatat'}</span><br />
                        <span>Kelurahan: {location?.kelurahan || location?.nama_lokasi || point.neighborhood || 'Belum tercatat'}</span><br />
                        {point.eventStatus && <><span>Status kejadian: {point.eventStatus.replaceAll('_', ' ')}</span><br /></>}
                        {point.waterHeight !== null && point.waterHeight !== undefined && <><span>Ketinggian air tercatat: {point.waterHeight} cm</span><br /></>}
                        {point.impact && <><span>Dampak: {point.impact}</span><br /></>}
                        <small>Status lokasi: {(location?.status_lokasi || point.locationStatus || 'belum_terverifikasi').replaceAll('_', ' ')}</small><br />
                        {location && <small>Lokasi terdampak yang dicatat sumber</small>}
                        {(location?.sumber_koordinat || point.coordinateSource) && <><br /><small>Sumber koordinat: {location?.sumber_koordinat || point.coordinateSource}</small></>}
                        {source && <><br /><small>Sumber: {source.sumber_nama}</small></>}
                        {eventSource && <><br /><a href={eventSource} target="_blank" rel="noreferrer">Buka sumber informasi</a></>}
                      </Popup>
                    </CircleMarker>
                  )
                })}
              </MapContainer>
            </div>
          ) : (
            <div className="flex min-h-[360px] flex-col items-center justify-center bg-[#faf8f6] px-5 py-12 text-center">
              <span className="rounded-full bg-white p-4 text-slate-400 shadow-sm"><MapPinOff size={25} /></span>
              <h3 className="mt-4 font-semibold text-slate-800">Tidak ada geometri pada layer aktif</h3>
              <p className="mt-1 max-w-md text-sm leading-6 text-slate-500">Titik dan polygon hanya digambar saat koordinat WGS84 atau GeoJSON bersumber tersedia.</p>
            </div>
          )}
        </div>
        <aside className="map-location-panel min-w-0" aria-label="Daftar lokasi pada peta">
          <div className="border-b border-slate-100 p-4">
            <h3 className="font-bold text-[#432f2e]">Cari dan pilih lokasi</h3>
            <p className="mt-1 text-xs leading-5 text-slate-500">Memilih lokasi akan menggeser peta jika koordinat atau polygon sumber tersedia.</p>
            <label className="relative mt-3 block">
              <span className="sr-only">Cari kecamatan, kelurahan, fasilitas, atau kejadian</span>
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="Cari lokasi peta"
                className="field-control pl-9"
                placeholder="Cari kejadian, fasilitas, wilayah..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <label className="mt-2 block">
              <span className="sr-only">Kategori lokasi</span>
              <select aria-label="Kategori lokasi peta" className="field-control" value={locationCategory} onChange={(event) => setLocationCategory(event.target.value)}>
                {categoryOptions.map(([value, label]) => (
                  <option key={value} value={value}>{label}{value === 'all' ? ` (${allLocationItems.length})` : ` (${allLocationItems.filter((item) => item.category === value).length})`}</option>
                ))}
              </select>
            </label>
            {focusMessage && <p role="status" className="mt-2 rounded-lg bg-amber-50 p-2 text-xs leading-5 text-amber-900">{focusMessage}</p>}
          </div>
          <div className="map-location-list" aria-live="polite">
            {locationItems.length ? locationItems.map((item) => (
              <div className="map-location-row" key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    setMapFocus(item.target)
                    setFocusMessage(item.target ? '' : 'Lokasi ini tersimpan, tetapi belum memiliki koordinat atau polygon sumber untuk dipusatkan pada peta.')
                  }}
                  className="flex min-w-0 flex-1 items-start gap-2.5 rounded-lg text-left hover:bg-[#f3f6f7]"
                >
                  <span className={`map-location-symbol map-location-symbol-${item.category}`}>
                    {item.category === 'events' ? '●'
                      : item.category === 'bpbd' ? '🛡️'
                        : item.category === 'fire' ? '🚒'
                          : item.category === 'hospital' ? '🏥'
                            : item.category === 'health' ? '✚'
                              : item.category === 'risk' ? '◆'
                                : '⌖'}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-[#432f2e]">{item.title}</span>
                    <span className="mt-0.5 block truncate text-[11px] text-slate-500">{item.detail}</span>
                    <span className={`mt-1 block text-[10px] font-semibold ${item.target ? 'text-emerald-800' : 'text-amber-800'}`}>{item.status}</span>
                  </span>
                </button>
                {item.sourceUrl && <a href={item.sourceUrl} target="_blank" rel="noreferrer" aria-label={`Buka sumber ${item.title}`} className="map-source-link">↗</a>}
              </div>
            )) : <p className="p-5 text-center text-sm text-slate-500">Tidak ada lokasi yang cocok dengan pencarian.</p>}
          </div>
          <p className="border-t border-slate-100 px-4 py-3 text-[11px] leading-5 text-slate-500">
            {locationItems.length} lokasi pada kategori ini. Data tanpa koordinat tetap dicantumkan dan tidak diberi titik perkiraan.
          </p>
        </aside>
      </div>
    </div>
  )
}

function LayerButton({ active, color, onClick, children }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${active ? 'border-slate-300 bg-slate-100 text-slate-800' : 'border-slate-200 bg-white text-slate-500'}`}
    >
      <span className={`h-2 w-2 rounded-full ${color}`} />{children}
    </button>
  )
}
