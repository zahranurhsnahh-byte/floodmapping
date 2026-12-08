import { useEffect, useMemo, useState } from 'react'
import {
  Activity, AlertTriangle, ArrowDownRight, ArrowUpRight, BarChart3, CalendarDays,
  BellRing, CircleHelp, ClipboardList, Clock3, Cross, Droplets, Filter,
  FileText, Hospital, Info, Map as MapIcon, MapPin, Menu, Newspaper, Search, Shield, SlidersHorizontal, X,
} from 'lucide-react'
import AdminPage from './components/AdminPage.jsx'
import { AnnouncementsPage, CommunityReportsPage } from './components/CommunityPages.jsx'
import MapPanel from './components/MapPanel.jsx'
import { InformationPage, RiskAreas } from './components/PortalPages.jsx'
import './App.css'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

const navigation = [
  { id: 'ringkasan', label: 'Ringkasan', icon: Activity },
  { id: 'kejadian', label: 'Kejadian banjir', icon: Droplets },
  { id: 'rawan', label: 'Wilayah rawan', icon: AlertTriangle },
  { id: 'informasi', label: 'Berita & kesiapsiagaan', icon: Newspaper },
  { id: 'wilayah', label: 'Data wilayah', icon: MapIcon },
  { id: 'fasilitas', label: 'Fasilitas bencana', icon: Hospital },
  { id: 'analisis', label: 'Analisis data', icon: BarChart3 },
  { id: 'pengumuman', label: 'Pengumuman', icon: BellRing },
  { id: 'laporan', label: 'Lapor kejadian', icon: FileText },
  { id: 'admin', label: 'Kelola data', icon: Shield },
  { id: 'tentang', label: 'Tentang aplikasi', icon: CircleHelp },
]

async function api(path) {
  let response
  try {
    response = await fetch(`${API_BASE}${path}`)
  } catch (error) {
    throw new Error(`Tidak dapat menghubungi backend di ${API_BASE}: ${error.message}`)
  }
  const contentType = response.headers.get('content-type') || ''
  let data
  try {
    data = contentType.includes('application/json') ? await response.json() : null
  } catch {
    throw new Error(`Backend mengirim respons yang tidak dapat dibaca (HTTP ${response.status}).`)
  }
  if (!response.ok) {
    throw new Error(data?.error || `Permintaan API gagal (HTTP ${response.status}).`)
  }
  if (data === null) {
    throw new Error(`Backend mengirim respons non-JSON (HTTP ${response.status}).`)
  }
  return data
}

function formatDate(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
    .format(new Date(`${String(value).slice(0, 10)}T00:00:00`))
}

function formatDateTime(value) {
  if (!value) return 'Belum ada pembaruan tercatat'
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(value))
}

function sourceUrl(value) {
  const match = String(value || '').match(/https?:\/\/[^\s]+/)
  return match ? match[0].replace(/[),.]+$/, '') : null
}

function MetricCard({ title, value, caption, icon: Icon, tone }) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{title}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
            {value === null ? '—' : value}
          </p>
          <p className="mt-1 text-xs text-slate-500">{caption}</p>
        </div>
        <span className={`rounded-xl p-3 ${tone}`}>
          <Icon size={20} aria-hidden="true" />
        </span>
      </div>
    </article>
  )
}

function SectionHeading({ eyebrow, title, description, action }) {
  return (
    <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
      <div>
        {eyebrow && <p className="mb-1 text-xs font-bold uppercase tracking-[0.16em] text-blue-700">{eyebrow}</p>}
        <h2 className="text-2xl font-bold tracking-tight text-slate-950">{title}</h2>
        {description && <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-500">{description}</p>}
      </div>
      {action}
    </div>
  )
}

function EmptyState({ icon: Icon = Info, title, children }) {
  return (
    <div className="flex min-h-44 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-5 py-8 text-center">
      <span className="mb-3 rounded-full bg-white p-3 text-slate-500 shadow-sm"><Icon size={20} /></span>
      <h3 className="font-semibold text-slate-800">{title}</h3>
      {children && <p className="mt-1 max-w-lg text-sm leading-6 text-slate-500">{children}</p>}
    </div>
  )
}

function DataTable({ headers, children, empty }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>{headers.map((header) => <th className="px-5 py-3.5" key={header}>{header}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">{children}</tbody>
        </table>
      </div>
      {empty && <div className="px-5 py-10"><EmptyState icon={ClipboardList} title={empty} /></div>}
    </div>
  )
}

function BarList({ items, label, nameKey = 'nama' }) {
  const maxValue = Math.max(...items.map((item) => Number(item.jumlah)), 1)
  if (!items.length) return <EmptyState icon={BarChart3} title="Belum ada data untuk ditampilkan" />

  return (
    <div className="space-y-4">
      {items.map((item, index) => (
        <div key={`${item[nameKey]}-${index}`}>
          <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
            <span className="truncate font-medium text-slate-700">{label(item)}</span>
            <span className="shrink-0 font-semibold text-slate-900">{item.jumlah}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-blue-600" style={{ width: `${(item.jumlah / maxValue) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  )
}

function Overview({ dashboard, mapEvents, boundaryRegions, latestEvent, facilities, riskAreas, information, onNavigate, connected }) {
  const potential = information.find((item) => item.kategori === 'potensi')
  const preparedness = information.find((item) => item.kategori === 'kesiapsiagaan')
  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow="Pusat informasi kebencanaan"
        title="Informasi banjir Pangkalpinang"
        description="Kejadian aktual, wilayah yang diberitakan rawan, dan langkah kesiapsiagaan ditampilkan terpisah."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => onNavigate('admin')} className="inline-flex items-center gap-2 self-start rounded-xl bg-blue-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 sm:self-auto"><Shield size={16} />Login Admin</button>
            <span className={`inline-flex items-center gap-2 self-start rounded-full border px-3 py-1.5 text-xs font-semibold sm:self-auto ${connected ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
              <span className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-500' : 'bg-amber-500'}`} /> {connected ? 'Informasi terhubung' : 'Memuat informasi'}
            </span>
          </div>
        }
      />
      <section className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 sm:flex-row sm:items-center">
        <span>Data terakhir diperbarui: <strong className="text-slate-800">{formatDateTime(dashboard?.data_diperbarui_pada)}</strong></span>
        <span>Sumber informasi terakhir diperiksa: <strong className="text-slate-800">{formatDate(dashboard?.sumber_diperiksa_pada)}</strong></span>
      </section>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard title="Kejadian banjir" value={dashboard?.kejadian ?? null} caption="Catatan kejadian aktual" icon={Droplets} tone="bg-red-50 text-red-600" />
        <MetricCard title="Kecamatan" value={dashboard?.kecamatan ?? null} caption="Wilayah administrasi" icon={MapPin} tone="bg-blue-50 text-blue-700" />
        <MetricCard title="Kelurahan" value={dashboard?.kelurahan ?? null} caption="Data wilayah terdaftar" icon={MapIcon} tone="bg-cyan-50 text-cyan-700" />
        <MetricCard title="Fasilitas bencana" value={dashboard?.fasilitas ?? null} caption="Fasilitas dalam basis data" icon={Cross} tone="bg-indigo-50 text-indigo-700" />
        <MetricCard title="Kelurahan rawan" value={dashboard?.wilayah_rawan ?? null} caption="Disebut sumber; tanpa poligon" icon={AlertTriangle} tone="bg-amber-50 text-amber-700" />
      </div>

      <section className="grid gap-4 lg:grid-cols-2">
        {latestEvent ? (
          <article className="rounded-2xl border border-red-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <span className="inline-flex items-center gap-2 rounded-full bg-red-50 px-3 py-1 text-xs font-bold text-red-800"><Droplets size={14} /> KEJADIAN AKTUAL</span>
              <span className="text-xs font-semibold text-slate-500">{formatDate(latestEvent.tanggal_kejadian)}</span>
            </div>
            <h3 className="mt-4 text-lg font-bold text-slate-900">Kejadian banjir terbaru dalam catatan</h3>
            <p className="mt-1 text-sm text-slate-600">{latestEvent.jenis_kejadian} · {latestEvent.kelurahan || latestEvent.kecamatan || latestEvent.lokasi_terdampak?.[0]?.nama_lokasi || 'Wilayah belum tercatat'}{latestEvent.kelurahan && latestEvent.kecamatan ? `, ${latestEvent.kecamatan}` : ''}</p>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${latestEvent.status_verifikasi === 'terverifikasi' ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>{latestEvent.status_verifikasi === 'terverifikasi' ? 'Sumber diperiksa' : 'Belum terverifikasi'}</span>
              {sourceUrl(latestEvent.sumber_data) ? <a href={sourceUrl(latestEvent.sumber_data)} target="_blank" rel="noreferrer" className="text-xs font-semibold text-blue-700 hover:underline">Sumber kejadian ↗</a> : <span className="text-xs text-slate-500">Sumber belum dicantumkan</span>}
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-500">Diurutkan menurut tanggal kejadian, bukan tanggal publikasi berita. Informasi potensi dan kesiapsiagaan tidak dihitung sebagai kejadian aktual.</p>
          </article>
        ) : <EmptyState title="Belum ada laporan kejadian aktual" />}
        <article className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <div className="flex items-start justify-between gap-3">
            <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-bold text-amber-900"><AlertTriangle size={14} /> KERAWANAN / POTENSI</span>
            <span className="text-xs font-semibold text-amber-800">{potential ? formatDate(potential.tanggal_publikasi) : 'Belum ada informasi'}</span>
          </div>
          <h3 className="mt-4 text-lg font-bold text-amber-950">{potential?.judul || 'Informasi potensi belum tersedia'}</h3>
          <p className="mt-2 text-sm leading-6 text-amber-900">{potential?.ringkasan || 'Belum ada informasi potensi banjir yang dipublikasikan.'}</p>
          <button onClick={() => onNavigate('rawan')} className="mt-3 text-sm font-bold text-amber-950 underline">Lihat daftar wilayah rawan</button>
        </article>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4">
          <h3 className="font-bold text-slate-900">Peta informasi kebencanaan</h3>
          <p className="mt-0.5 text-xs text-slate-500">Layer kejadian, fasilitas, dan daftar rawan dipisah; hanya titik dengan koordinat SRID 4326 yang menjadi marker.</p>
        </div>
        <MapPanel events={mapEvents} facilities={facilities} riskAreas={riskAreas} regions={boundaryRegions} onViewRisks={() => onNavigate('rawan')} />
      </section>

      <section className="rounded-2xl border border-blue-200 bg-blue-50 p-5">
        <div className="flex items-start gap-3"><Newspaper size={19} className="mt-0.5 shrink-0 text-blue-700" /><div><p className="text-xs font-bold uppercase tracking-wide text-blue-800">Berita kesiapsiagaan</p><h3 className="mt-1 font-bold text-slate-900">{preparedness?.judul || 'Belum ada berita kesiapsiagaan'}</h3><p className="mt-1 text-sm leading-6 text-slate-600">{preparedness?.ringkasan || 'Informasi belum tersedia.'}</p><button onClick={() => onNavigate('informasi')} className="mt-2 text-sm font-semibold text-blue-800 hover:underline">Baca berita dan sumber</button></div></div>
      </section>
    </div>
  )
}

function Incidents({ events, options, filters, setFilters, loading }) {
  const neighborhoods = options.kelurahan.filter((item) => !filters.kecamatan || item.kecamatan === filters.kecamatan)
  const update = (key, value) => setFilters((current) => ({ ...current, [key]: value }))
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

  return (
    <div className="space-y-5">
      <SectionHeading eyebrow="Riwayat kejadian" title="Kejadian banjir aktual" description="Urutan berdasarkan tanggal kejadian sebenarnya. Setiap baris menampilkan sumber dan status verifikasinya." />
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-800"><SlidersHorizontal size={17} /> Filter data</div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-8">
          <label className="relative sm:col-span-2 xl:col-span-2">
            <span className="sr-only">Cari data</span>
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={filters.q} onChange={(event) => update('q', event.target.value)} placeholder="Cari kejadian atau sumber..." className="field-control pl-9" />
          </label>
          <label><span className="sr-only">Kecamatan</span><select value={filters.kecamatan} onChange={(event) => setFilters((current) => ({ ...current, kecamatan: event.target.value, kelurahan: '' }))} className="field-control"><option value="">Semua kecamatan</option>{options.kecamatan.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label><span className="sr-only">Kelurahan</span><select value={filters.kelurahan} onChange={(event) => update('kelurahan', event.target.value)} className="field-control"><option value="">Semua kelurahan</option>{neighborhoods.map((item) => <option key={item.kelurahan}>{item.kelurahan}</option>)}</select></label>
          <label><span className="sr-only">Jenis kejadian</span><select value={filters.jenis} onChange={(event) => update('jenis', event.target.value)} className="field-control"><option value="">Semua jenis</option>{options.jenis.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label><span className="sr-only">Tahun</span><select value={filters.tahun} onChange={(event) => update('tahun', event.target.value)} className="field-control"><option value="">Semua tahun</option>{options.tahun.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
          <label><span className="sr-only">Bulan</span><select value={filters.bulan} onChange={(event) => update('bulan', event.target.value)} className="field-control"><option value="">Semua bulan</option>{months.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}</select></label>
          <div className="grid grid-cols-2 gap-2 sm:col-span-2 xl:col-span-2">
            <label><span className="sr-only">Tanggal mulai</span><input aria-label="Tanggal mulai" type="date" value={filters.mulai} onChange={(event) => update('mulai', event.target.value)} className="field-control" /></label>
            <label><span className="sr-only">Tanggal akhir</span><input aria-label="Tanggal akhir" type="date" value={filters.sampai} onChange={(event) => update('sampai', event.target.value)} className="field-control" /></label>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1"><CalendarDays size={14} /> Tanggal akhir termasuk dalam rentang pencarian.</span>
          <button onClick={() => setFilters({ q: '', kecamatan: '', kelurahan: '', jenis: '', tahun: '', bulan: '', mulai: '', sampai: '' })} className="font-semibold text-blue-700 hover:underline">Reset filter</button>
        </div>
      </section>
      <div className="flex items-center justify-between text-sm text-slate-500"><span>{loading ? 'Memuat data...' : `${events.length} peristiwa unik ditemukan`}</span><span className="hidden sm:inline">Satu peristiwa dihitung sekali meskipun beberapa lokasi atau laporan terkait</span></div>
      <DataTable headers={['Tanggal kejadian', 'Jenis kejadian', 'Wilayah terdampak', 'Status sumber', 'Diperbarui', 'Koordinat', 'Sumber informasi']} empty={!loading && !events.length ? (filters.tahun ? `Belum ada data kejadian tercatat untuk tahun ${filters.tahun}` : 'Tidak ada kejadian yang sesuai dengan filter') : null}>
        {events.map((event) => (
          <tr key={event.id_kejadian} className="hover:bg-slate-50">
            <td className="whitespace-nowrap px-5 py-4 font-medium text-slate-700">{formatDate(event.tanggal_kejadian)}</td>
            <td className="px-5 py-4"><span className="inline-flex items-center gap-2 font-semibold text-slate-800"><span className="h-2 w-2 rounded-full bg-red-500" />{event.jenis_kejadian}</span></td>
            <td className="px-5 py-4 text-slate-600">
              {event.kelurahan || event.kecamatan
                ? `${event.kelurahan || '—'}${event.kecamatan ? `, ${event.kecamatan}` : ''}`
                : event.lokasi_terdampak?.length
                  ? <details><summary className="cursor-pointer font-medium text-blue-700">{event.lokasi_terdampak.length} lokasi terdampak</summary><ul className="mt-2 list-inside list-disc space-y-1 text-xs">{event.lokasi_terdampak.map((location) => <li key={location.id_lokasi}>{location.nama_lokasi}{location.kecamatan ? `, ${location.kecamatan}` : ''}{location.rumah_terdampak ? ` · ${location.catatan?.toLowerCase().includes('sekitar') ? 'sekitar ' : ''}${location.rumah_terdampak} rumah` : ''}</li>)}</ul></details>
                  : 'Wilayah belum tercatat'}
            </td>
            <td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${event.status_verifikasi === 'terverifikasi' ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>{event.status_verifikasi === 'terverifikasi' ? 'Terverifikasi' : 'Belum terverifikasi'}</span></td>
            <td className="whitespace-nowrap px-5 py-4 text-xs text-slate-500">{event.diperbarui_pada ? formatDateTime(event.diperbarui_pada) : 'Belum tercatat'}</td>
            <td className="px-5 py-4">
              {(() => {
                const exactLocation = event.longitude !== null && event.latitude !== null
                  ? event
                  : event.lokasi_terdampak?.find((location) => location.longitude !== null && location.latitude !== null)
                const hasApproximateArea = Boolean(event.geometri_geojson)
                  || event.lokasi_terdampak?.some((location) => Boolean(location.geometri_geojson))
                const status = exactLocation
                  ? exactLocation.status_lokasi || exactLocation.ketepatan_lokasi || 'belum_terverifikasi'
                  : hasApproximateArea ? 'perkiraan_kelurahan' : 'belum_berkoordinat'
                return <span className="text-xs text-slate-600">{status.replaceAll('_', ' ')}</span>
              })()}
            </td>
            <td className="max-w-[260px] px-5 py-4 text-xs text-slate-500">
              {event.sumber_laporan?.length
                ? (
                  <ul className="space-y-2">
                    {event.sumber_laporan.map((source) => (
                      <li key={source.id_sumber} className="border-b border-slate-100 pb-2 last:border-0">
                        <div>
                          {sourceUrl(source.sumber_url)
                            ? <a href={sourceUrl(source.sumber_url)} target="_blank" rel="noreferrer" className="font-medium text-blue-700 hover:underline">{source.sumber_nama} ↗</a>
                            : <span>{source.sumber_nama}</span>}
                          {source.tanggal_publikasi && <span className="ml-1 text-slate-400">({formatDate(source.tanggal_publikasi)})</span>}
                          <span className="ml-1 text-slate-400">· {source.status_verifikasi === 'terverifikasi' ? 'Terverifikasi' : source.status_verifikasi === 'belum_terverifikasi' ? 'Belum terverifikasi' : 'Diberitakan'}</span>
                        </div>
                        {(source.ringkasan || source.penyebab || source.catatan_verifikasi || source.jumlah_rumah_terdampak || source.jumlah_keluarga_terdampak || source.jumlah_warga_terdampak) && (
                          <details className="mt-1">
                            <summary className="cursor-pointer text-slate-500">Ringkasan & dampak</summary>
                            <div className="mt-1 space-y-1 leading-5 text-slate-600">
                              {source.ringkasan && <p>{source.ringkasan}</p>}
                              {source.penyebab && <p><strong>Penyebab:</strong> {source.penyebab}</p>}
                              {(source.jumlah_rumah_terdampak || source.jumlah_keluarga_terdampak || source.jumlah_warga_terdampak) && (
                                <p><strong>Dampak yang dilaporkan:</strong> {[(source.jumlah_rumah_terdampak && `${/sekitar|perkiraan/i.test(`${source.ringkasan || ''} ${source.catatan_verifikasi || ''}`) ? 'sekitar ' : ''}${source.jumlah_rumah_terdampak} rumah`), source.jumlah_keluarga_terdampak && `${source.jumlah_keluarga_terdampak} keluarga`, source.jumlah_warga_terdampak && `${source.jumlah_warga_terdampak} warga`].filter(Boolean).join(', ')}</p>
                              )}
                              {source.catatan_verifikasi && <p><strong>Catatan:</strong> {source.catatan_verifikasi}</p>}
                            </div>
                          </details>
                        )}
                      </li>
                    ))}
                  </ul>
                )
                : sourceUrl(event.sumber_data) ? <a href={sourceUrl(event.sumber_data)} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">Sumber laporan ↗</a> : 'Belum dicantumkan'}
            </td>
          </tr>
        ))}
      </DataTable>
    </div>
  )
}

function pointInRing(longitude, latitude, ring) {
  let inside = false
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
    const [currentLongitude, currentLatitude] = ring[index]
    const [previousLongitude, previousLatitude] = ring[previous]
    const crosses = (currentLatitude > latitude) !== (previousLatitude > latitude)
      && longitude < (previousLongitude - currentLongitude) * (latitude - currentLatitude)
        / (previousLatitude - currentLatitude) + currentLongitude
    if (crosses) inside = !inside
  }
  return inside
}

function geometryContainsPoint(value, longitude, latitude) {
  let geometry = value
  if (typeof geometry === 'string') {
    try {
      geometry = JSON.parse(geometry)
    } catch {
      return false
    }
  }
  if (geometry?.type === 'Feature') geometry = geometry.geometry
  const polygons = geometry?.type === 'Polygon'
    ? [geometry.coordinates]
    : geometry?.type === 'MultiPolygon' ? geometry.coordinates : []
  return polygons.some((polygon) => {
    if (!polygon?.length || !pointInRing(longitude, latitude, polygon[0])) return false
    return !polygon.slice(1).some((hole) => pointInRing(longitude, latitude, hole))
  })
}

function Regions({ regions, events, facilities, riskAreas, boundaryRegions }) {
  const [selectedRegionId, setSelectedRegionId] = useState('')
  const grouped = useMemo(() => {
    const result = new Map()
    regions.forEach((region) => {
      const current = result.get(region.kecamatan) || { kecamatan: region.kecamatan, kelurahan: 0, kejadian: 0 }
      current.kelurahan += 1
      current.kejadian += Number(region.jumlah_kejadian)
      result.set(region.kecamatan, current)
    })
    return [...result.values()].sort((a, b) => b.kejadian - a.kejadian || a.kecamatan.localeCompare(b.kecamatan, 'id'))
  }, [regions])
  const selectedRegion = regions.find((region) => String(region.id_wilayah) === selectedRegionId)
  const selectedBoundary = boundaryRegions.find((region) => (
    String(region.id_wilayah) === selectedRegionId && region.geometri_geojson
  ))
  const selectedEvents = selectedRegion ? events.filter((event) => (
    Number(event.id_wilayah) === Number(selectedRegion.id_wilayah)
    || (event.kecamatan === selectedRegion.kecamatan && event.kelurahan === selectedRegion.kelurahan)
    || (event.lokasi_terdampak || []).some((location) => (
      Number(location.id_wilayah) === Number(selectedRegion.id_wilayah)
      || (location.kecamatan === selectedRegion.kecamatan
        && (location.kelurahan || location.nama_lokasi) === selectedRegion.kelurahan)
    ))
  )).sort((left, right) => String(right.tanggal_kejadian).localeCompare(String(left.tanggal_kejadian))) : events
  const selectedRiskAreas = selectedRegion ? riskAreas.filter((area) => (
    Number(area.id_wilayah) === Number(selectedRegion.id_wilayah)
    || (area.kecamatan_sumber === selectedRegion.kecamatan
      && area.kelurahan_sumber === selectedRegion.kelurahan)
  )) : riskAreas
  const relatedFacilities = selectedBoundary ? facilities.filter((facility) => (
    facility.longitude !== null && facility.latitude !== null
    && geometryContainsPoint(
      selectedBoundary.geometri_geojson,
      Number(facility.longitude),
      Number(facility.latitude),
    )
  )) : []

  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Administrasi wilayah" title="Data kecamatan & kelurahan" description="Pilih kelurahan untuk melihat riwayat yang tercatat, status kerawanan, polygon batas bersumber, dan fasilitas yang berada di dalam polygon jika tersedia." />
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <label className="block max-w-xl">
          <span className="mb-1.5 block text-sm font-semibold text-slate-700">Cari dan pilih kelurahan</span>
          <select value={selectedRegionId} onChange={(event) => setSelectedRegionId(event.target.value)} className="field-control">
            <option value="">Tampilkan seluruh wilayah</option>
            {regions.map((region) => <option key={region.id_wilayah} value={region.id_wilayah}>{region.kelurahan} · {region.kecamatan}</option>)}
          </select>
        </label>
        {selectedRegion && (
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <AdminRegionMetric label="Riwayat kejadian" value={selectedEvents.length} />
            <AdminRegionMetric label="Catatan kerawanan" value={selectedRiskAreas.length} />
            <AdminRegionMetric label="Fasilitas di dalam polygon batas" value={selectedBoundary ? relatedFacilities.length : '—'} />
          </div>
        )}
      </section>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4">
          <h3 className="font-bold text-slate-900">{selectedRegion ? `Peta ${selectedRegion.kelurahan}, ${selectedRegion.kecamatan}` : 'Peta wilayah dan kejadian'}</h3>
          {selectedRegion && !selectedBoundary && <p className="mt-1 text-xs leading-5 text-amber-900">Polygon batas kelurahan belum tersedia. Fasilitas tidak dapat dipadankan secara spasial; tidak ada lokasi yang diasumsikan.</p>}
        </div>
        <MapPanel
          events={selectedRegion ? selectedEvents : events}
          facilities={selectedRegion ? relatedFacilities : facilities}
          riskAreas={selectedRiskAreas}
          regions={selectedRegion ? boundaryRegions.filter((region) => String(region.id_wilayah) === selectedRegionId) : boundaryRegions}
        />
      </section>
      {selectedRegion && (
        <div className="grid gap-4 xl:grid-cols-3">
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="font-bold text-slate-900">Riwayat banjir</h3>
            {selectedEvents.length ? (
              <ul className="mt-3 space-y-3">
                {selectedEvents.map((event) => (
                  <li key={event.id_kejadian} className="border-t border-slate-100 pt-3">
                    <p className="text-xs font-semibold text-slate-500">{formatDate(event.tanggal_kejadian)}</p>
                    <p className="mt-1 text-sm font-semibold text-slate-800">{event.jenis_kejadian}</p>
                    {event.deskripsi && <p className="mt-1 text-xs leading-5 text-slate-600">{event.deskripsi}</p>}
                    {sourceUrl(event.sumber_data) && <a className="mt-1 inline-block text-xs font-semibold text-blue-700 hover:underline" href={sourceUrl(event.sumber_data)} target="_blank" rel="noreferrer">Sumber kejadian ↗</a>}
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-slate-500">Belum ada kejadian yang tercatat untuk kelurahan ini.</p>}
          </section>
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="font-bold text-slate-900">Informasi kerawanan</h3>
            {selectedRiskAreas.length ? (
              <ul className="mt-3 space-y-3">
                {selectedRiskAreas.map((area) => (
                  <li key={area.id_rawan} className="border-t border-slate-100 pt-3">
                    <p className="text-sm font-semibold text-slate-800">{area.status_verifikasi.replaceAll('_', ' ')}</p>
                    <p className="mt-1 text-xs leading-5 text-slate-600">{area.catatan_pemetaan || 'Dicatat dari sumber; tidak selalu disertai geometri.'}</p>
                    {sourceUrl(area.sumber_url) && <a className="mt-1 inline-block text-xs font-semibold text-blue-700 hover:underline" href={sourceUrl(area.sumber_url)} target="_blank" rel="noreferrer">Sumber kerawanan ↗</a>}
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-slate-500">Tidak ada informasi kerawanan yang dipadankan dengan kelurahan ini.</p>}
          </section>
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="font-bold text-slate-900">Fasilitas terkait</h3>
            {selectedBoundary ? relatedFacilities.length ? (
              <ul className="mt-3 space-y-3">
                {relatedFacilities.map((facility) => (
                  <li key={facility.id_fasilitas} className="border-t border-slate-100 pt-3">
                    <p className="text-sm font-semibold text-slate-800">{facility.nama_fasilitas}</p>
                    <p className="text-xs text-slate-500">{facility.jenis_fasilitas}</p>
                    {facility.alamat && <p className="mt-1 text-xs text-slate-600">{facility.alamat}</p>}
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-slate-500">Belum ada fasilitas berkoordinat di dalam polygon kelurahan.</p>
              : <p className="mt-2 text-sm text-slate-500">Fasilitas belum dapat dipadankan karena polygon batas bersumber belum tersedia.</p>}
          </section>
        </div>
      )}
      <div className="grid gap-5 xl:grid-cols-[0.85fr_1.15fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-5 font-bold text-slate-900">Kejadian per kecamatan</h3>
          <BarList items={grouped} nameKey="kecamatan" label={(item) => item.kecamatan} />
        </section>
        <DataTable headers={['Kecamatan', 'Kelurahan', 'Kejadian aktual', 'Sumber data', 'Diperbarui']} empty={!regions.length ? 'Data wilayah belum tersedia' : null}>
          {regions.map((region) => (
            <tr key={region.id_wilayah} className="hover:bg-slate-50">
              <td className="px-5 py-3.5 font-medium text-slate-700">{region.kecamatan}</td>
              <td className="px-5 py-3.5 text-slate-600">{region.kelurahan}</td>
              <td className="px-5 py-3.5"><span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800">{region.jumlah_kejadian}</span>{Number(region.status_rawan) > 0 && <span className="ml-2 rounded-full bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800">Disebut rawan</span>}</td>
              <td className="px-5 py-3.5 text-xs text-slate-500">{region.sumber_data || 'Belum dicantumkan'}</td>
              <td className="px-5 py-3.5 text-xs text-slate-500">{region.diperbarui_pada ? formatDateTime(region.diperbarui_pada) : 'Belum tercatat'}</td>
            </tr>
          ))}
        </DataTable>
      </div>
      <p className="text-xs leading-5 text-slate-500">Jika suatu kejadian belum terhubung melalui ID wilayah dan nama wilayahnya kosong, jumlah tersebut tidak dapat dialokasikan ke kelurahan tertentu.</p>
    </div>
  )
}

function AdminRegionMetric({ label, value }) {
  return <article className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-xl font-bold text-slate-900">{value}</p></article>
}

function Facilities({ facilities, events, regions }) {
  return (
    <div className="space-y-5">
      <SectionHeading eyebrow="Kesiapsiagaan" title="Fasilitas bencana" description="Lokasi fasilitas hanya dipetakan apabila koordinat dengan SRID 4326 tercatat di database." />
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4">
          <h3 className="font-bold text-slate-900">Peta kejadian dan fasilitas</h3>
          <p className="mt-1 text-xs text-slate-500">Peta tidak mengasumsikan alamat atau membuat koordinat untuk fasilitas yang belum memiliki titik.</p>
        </div>
        <MapPanel events={events} facilities={facilities} regions={regions} />
      </section>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {facilities.map((facility) => {
          const located = facility.longitude !== null && facility.latitude !== null
          return (
            <article key={facility.id_fasilitas} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <span className="rounded-xl bg-blue-50 p-3 text-blue-700"><Hospital size={21} /></span>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${located ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{located ? 'Koordinat tersedia' : 'Tanpa koordinat'}</span>
              </div>
              <h3 className="mt-4 font-bold text-slate-900">{facility.nama_fasilitas}</h3>
              <p className="mt-1 text-sm text-slate-500">{facility.jenis_fasilitas}</p>
              <div className="mt-4 border-t border-slate-100 pt-3 text-xs leading-5 text-slate-500"><p>Sumber: {facility.sumber_data || 'Belum dicantumkan'}</p><p className="mt-1">Diperbarui: {formatDateTime(facility.diperbarui_pada)}</p></div>
            </article>
          )
        })}
      </div>
      {!facilities.length && <EmptyState title="Belum ada fasilitas tercatat" />}
    </div>
  )
}

function Analytics({ analysis, distances, dateRange, setDateRange }) {
  return (
    <div className="space-y-5">
      <SectionHeading eyebrow="Insight data" title="Analisis kejadian" description="Bandingkan catatan berdasarkan kecamatan, kelurahan, jenis, dan periode waktu." />
      <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-2 text-sm font-semibold text-slate-800">Pilih periode analisis</p>
          <div className="flex flex-wrap items-center gap-2">
            <input aria-label="Tanggal mulai analisis" type="date" value={dateRange.mulai} onChange={(event) => setDateRange((old) => ({ ...old, mulai: event.target.value }))} className="field-control w-auto" />
            <span className="text-xs text-slate-400">sampai</span>
            <input aria-label="Tanggal akhir analisis" type="date" value={dateRange.sampai} onChange={(event) => setDateRange((old) => ({ ...old, sampai: event.target.value }))} className="field-control w-auto" />
          </div>
        </div>
        <span className="text-xs text-slate-500">Periode dihitung dari tanggal kejadian.</span>
      </section>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-5 font-bold text-slate-900">Menurut kecamatan</h3>
          <BarList items={analysis.kecamatan} label={(item) => item.nama} />
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-5 font-bold text-slate-900">Menurut jenis kejadian</h3>
          <BarList items={analysis.jenis} label={(item) => item.nama} />
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-5 font-bold text-slate-900">Menurut kelurahan</h3>
          <BarList items={analysis.kelurahan} nameKey="kelurahan" label={(item) => `${item.kelurahan}, ${item.kecamatan}`} />
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-5 font-bold text-slate-900">Perubahan per bulan</h3>
          <BarList items={analysis.periode} nameKey="periode" label={(item) => item.periode} />
        </section>
        <section className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
          <h3 className="mb-1 font-bold text-slate-900">Wilayah rawan yang diberitakan</h3>
          <p className="mb-5 text-xs leading-5 text-slate-500">Jumlah daftar per kecamatan; bukan jumlah kejadian banjir.</p>
          <BarList items={analysis.kecamatan_rawan || []} label={(item) => item.nama} />
        </section>
        <section className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
          <h3 className="mb-1 font-bold text-slate-900">Kelurahan dalam pemetaan</h3>
          <p className="mb-5 text-xs leading-5 text-slate-500">Laporan menyebut 25 kelurahan. Poligon belum tersedia.</p>
          <BarList items={analysis.kelurahan_rawan || []} nameKey="kelurahan" label={(item) => `${item.kelurahan}, ${item.kecamatan}`} />
        </section>
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-start gap-3">
          <span className="rounded-lg bg-cyan-50 p-2 text-cyan-700"><ArrowDownRight size={18} /></span>
          <div><h3 className="font-bold text-slate-900">Analisis jarak ke fasilitas</h3><p className="mt-1 text-sm text-slate-500">Jarak garis lurus dalam meter, bukan jarak tempuh jalan.</p></div>
        </div>
        {distances.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="text-xs uppercase text-slate-500"><tr><th className="py-2">Kejadian</th><th className="py-2">Fasilitas</th><th className="py-2 text-right">Jarak</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{distances.map((item, index) => <tr key={`${item.id_kejadian}-${item.id_fasilitas}-${index}`}><td className="py-3">{item.jenis_kejadian} · {formatDate(item.tanggal_kejadian)}</td><td className="py-3">{item.nama_fasilitas}</td><td className="py-3 text-right font-semibold">{(item.jarak_meter / 1000).toFixed(2)} km</td></tr>)}</tbody>
            </table>
          </div>
        ) : (
          <div className="flex items-start gap-3 rounded-xl bg-amber-50 p-4 text-amber-900">
            <AlertTriangle size={18} className="mt-0.5 shrink-0" />
            <p className="text-sm leading-6">Belum ada pasangan kejadian dan fasilitas dengan koordinat SRID 4326 yang dapat dihitung. Data tanpa koordinat tidak disertakan.</p>
          </div>
        )}
      </section>
    </div>
  )
}

function About() {
  return (
    <div className="space-y-6">
      <SectionHeading eyebrow="Panduan aplikasi" title="Tentang FloodMapping" description="Peta dan ringkasan informasi kejadian banjir di Kota Pangkalpinang." />
      <div className="grid gap-5 lg:grid-cols-2">
        <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <span className="inline-flex rounded-xl bg-blue-50 p-3 text-blue-700"><Shield size={22} /></span>
          <h3 className="mt-4 text-lg font-bold text-slate-900">Tujuan aplikasi</h3>
          <p className="mt-2 text-sm leading-7 text-slate-600">Membantu masyarakat dan pemangku kepentingan melihat catatan kejadian banjir, kondisi wilayah, serta fasilitas bencana dalam satu tampilan yang mudah dipahami.</p>
        </article>
        <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <span className="inline-flex rounded-xl bg-cyan-50 p-3 text-cyan-700"><Info size={22} /></span>
          <h3 className="mt-4 text-lg font-bold text-slate-900">Sumber data</h3>
          <p className="mt-2 text-sm leading-7 text-slate-600">Data dibaca dari MariaDB `floodmapping`: kejadian, wilayah, fasilitas, artikel potensi/kesiapsiagaan, dan daftar wilayah rawan. Sumber serta status pemeriksaan ditampilkan jika tersedia.</p>
        </article>
        <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <span className="inline-flex rounded-xl bg-indigo-50 p-3 text-indigo-700"><Filter size={22} /></span>
          <h3 className="mt-4 text-lg font-bold text-slate-900">Cara menggunakan</h3>
          <ul className="mt-2 space-y-2 text-sm leading-6 text-slate-600">
            <li>• Ringkasan menampilkan angka utama dan peta lokasi yang koordinatnya tersedia.</li>
            <li>• Riwayat kejadian dapat disaring berdasarkan tahun, bulan, kecamatan, kelurahan, dan jenis.</li>
            <li>• Analisis menampilkan rekap wilayah, jenis, bulan, serta jarak jika titik kejadian dan fasilitas tersedia.</li>
            <li>• Administrator masuk dengan akun backend; halaman pengelolaan dilindungi sesi dan tidak menyediakan aksi hapus.</li>
          </ul>
        </article>
        <article className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
          <span className="inline-flex rounded-xl bg-white p-3 text-amber-700"><AlertTriangle size={22} /></span>
          <h3 className="mt-4 text-lg font-bold text-amber-950">Catatan kelengkapan data</h3>
          <p className="mt-2 text-sm leading-7 text-amber-900">Kejadian tanpa koordinat tetap muncul di daftar tanpa marker. Layer wilayah rawan hanya berupa daftar dari sumber berita; poligon batas kelurahan tidak tersedia. Koordinat peta menggunakan longitude dan latitude dengan SRID 4326.</p>
        </article>
      </div>
      <div className="rounded-2xl bg-slate-900 p-6 text-white">
        <div className="flex items-center gap-3"><Clock3 size={20} className="text-blue-300" /><h3 className="font-bold">Sumber peta dasar</h3></div>
        <p className="mt-2 text-sm leading-6 text-slate-300">Peta dasar menggunakan OpenStreetMap. Penanda hanya berasal dari koordinat pada database, bukan hasil perkiraan alamat.</p>
      </div>
    </div>
  )
}

function App() {
  const [page, setPage] = useState('ringkasan')
  const [dashboard, setDashboard] = useState(null)
  const [events, setEvents] = useState([])
  const [mapEvents, setMapEvents] = useState([])
  const [latestEvent, setLatestEvent] = useState(null)
  const [options, setOptions] = useState({ kecamatan: [], kelurahan: [], jenis: [], tahun: [], bulan: [] })
  const [regions, setRegions] = useState([])
  const [boundaryRegions, setBoundaryRegions] = useState([])
  const [facilities, setFacilities] = useState([])
  const [riskAreas, setRiskAreas] = useState([])
  const [riskPolygons, setRiskPolygons] = useState([])
  const [announcements, setAnnouncements] = useState([])
  const [information, setInformation] = useState([])
  const [analysis, setAnalysis] = useState({ kecamatan: [], kelurahan: [], jenis: [], periode: [], kecamatan_rawan: [], kelurahan_rawan: [] })
  const [distances, setDistances] = useState([])
  const [filters, setFilters] = useState({ q: '', kecamatan: '', kelurahan: '', jenis: '', tahun: '', bulan: '', mulai: '', sampai: '' })
  const [dateRange, setDateRange] = useState({ mulai: '', sampai: '' })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    Promise.all([
      api('/dashboard'), api('/opsi'), api('/wilayah'), api('/wilayah-geometri'), api('/fasilitas'), api('/kejadian?limit=1'), api('/kejadian'),
      api('/analisis/jarak'), api('/wilayah-rawan'), api('/informasi-bencana'),
      api('/area-rawan'), api('/pengumuman'),
    ]).then(([summary, filterOptions, regionRows, boundaryRows, facilityRows, latestRows, mapEventRows, distanceRows, riskRows, infoRows, polygonRows, announcementRows]) => {
      if (!active) return
      setDashboard(summary)
      setOptions(filterOptions)
      setRegions(regionRows)
      setBoundaryRegions(boundaryRows)
      setFacilities(facilityRows)
      setLatestEvent(latestRows[0] || null)
      setMapEvents(mapEventRows)
      setDistances(distanceRows)
      setRiskAreas(riskRows)
      setRiskPolygons(polygonRows.map((area) => ({
        ...area,
        id_rawan: `area-${area.id_area}`,
        kecamatan_sumber: area.kecamatan,
        kelurahan_sumber: area.kelurahan,
        catatan_pemetaan: area.deskripsi,
        geometri_risiko_geojson: area.geometri_geojson,
        geometri_risiko_sumber_nama: area.sumber_nama,
        geometri_risiko_sumber_url: area.sumber_url,
        sumber_url: area.sumber_url,
        kategori: `Tingkat kerawanan ${area.tingkat_kerawanan}`,
        cocok_dengan_wilayah: 1,
        geometri_tersedia: 1,
      })))
      setInformation(infoRows)
      setAnnouncements(announcementRows)
    }).catch((fetchError) => {
      if (active) setError(fetchError.message)
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [reloadKey])

  useEffect(() => {
    let active = true
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value) })
    api(`/kejadian?${params}`).then((rows) => {
      if (active) setEvents(rows)
    }).catch((fetchError) => {
      if (active) setError(fetchError.message)
    })
    return () => { active = false }
  }, [filters, reloadKey])

  useEffect(() => {
    let active = true
    const params = new URLSearchParams()
    Object.entries(dateRange).forEach(([key, value]) => { if (value) params.set(key, value) })
    api(`/analisis?${params}`).then((result) => {
      if (active) setAnalysis(result)
    }).catch((fetchError) => {
      if (active) setError(fetchError.message)
    })
    return () => { active = false }
  }, [dateRange, reloadKey])

  const currentPage = navigation.find((item) => item.id === page)
  const mapRiskAreas = [...riskAreas, ...riskPolygons]
  const content = page === 'ringkasan'
    ? <Overview dashboard={dashboard} mapEvents={mapEvents} boundaryRegions={boundaryRegions} latestEvent={latestEvent} facilities={facilities} riskAreas={mapRiskAreas} information={information} onNavigate={setPage} connected={!loading && !error} />
    : page === 'kejadian'
      ? <Incidents events={events} options={options} filters={filters} setFilters={setFilters} loading={loading && !events.length} />
      : page === 'rawan'
        ? <RiskAreas areas={riskAreas} polygonAreas={riskPolygons} events={mapEvents} facilities={facilities} regions={boundaryRegions} onNavigate={() => setPage('ringkasan')} />
        : page === 'informasi'
          ? <InformationPage information={information} />
          : page === 'wilayah'
        ? <Regions regions={regions} events={mapEvents} facilities={facilities} riskAreas={mapRiskAreas} boundaryRegions={boundaryRegions} />
          : page === 'fasilitas'
            ? <Facilities facilities={facilities} events={mapEvents} regions={boundaryRegions} />
            : page === 'analisis'
              ? <Analytics analysis={analysis} distances={distances} dateRange={dateRange} setDateRange={setDateRange} />
              : page === 'pengumuman'
                ? <AnnouncementsPage announcements={announcements} />
                : page === 'laporan'
                  ? <CommunityReportsPage regions={regions} />
                  : page === 'admin'
                ? <AdminPage events={events} facilities={facilities} regions={regions} information={information} riskAreas={riskAreas} riskPolygons={riskPolygons} onSaved={() => setReloadKey((value) => value + 1)} />
                : <About />

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 lg:grid lg:grid-cols-[252px_minmax(0,1fr)]">
      <aside className="hidden border-r border-slate-200 bg-white lg:fixed lg:inset-y-0 lg:flex lg:w-[252px] lg:flex-col">
        <Brand />
        <nav className="flex-1 space-y-1 px-3 py-5" aria-label="Navigasi utama">
          {navigation.map((item) => <NavItem key={item.id} item={item} active={page === item.id} onClick={() => setPage(item.id)} />)}
        </nav>
        <div className="m-4 rounded-xl bg-slate-50 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700"><span className="h-2 w-2 rounded-full bg-emerald-500" /> API aktif</div>
          <p className="mt-1 text-xs leading-5 text-slate-500">{loading ? 'Menghubungkan database...' : 'Terhubung ke basis data floodmapping.'}</p>
        </div>
      </aside>
      <div className="min-w-0 lg:col-start-2">
        <header className="sticky top-0 z-[500] border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-7 lg:px-9">
            <div className="flex items-center gap-3">
              <div className="lg:hidden"><Brand compact /></div>
              <div className="hidden lg:block">
                <p className="text-xs text-slate-500">Pangkalpinang / <span className="font-medium text-slate-800">{currentPage?.label}</span></p>
                <p className="mt-0.5 text-xs text-slate-400">Sistem informasi geografis kebencanaan</p>
              </div>
            </div>
            <button onClick={() => setMobileMenuOpen((open) => !open)} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 lg:hidden" aria-expanded={mobileMenuOpen} aria-label="Buka navigasi">
              {mobileMenuOpen ? <X size={17} /> : <Menu size={17} />} Menu
            </button>
            <div className="hidden items-center gap-2 rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 sm:flex">
              <MapPin size={14} /> Kota Pangkalpinang
            </div>
          </div>
          {mobileMenuOpen && (
            <nav className="grid grid-cols-2 gap-1 border-t border-slate-100 px-4 py-3 sm:grid-cols-3 lg:hidden" aria-label="Navigasi seluler">
              {navigation.map((item) => <NavItem key={item.id} item={item} active={page === item.id} onClick={() => { setPage(item.id); setMobileMenuOpen(false) }} />)}
            </nav>
          )}
        </header>
        <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-7 sm:py-8 lg:px-9">
          {error && <div role="alert" className="mb-5 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><AlertTriangle size={18} className="mt-0.5 shrink-0" /><div className="flex-1"><p className="font-semibold">Tidak dapat memuat data</p><p className="mt-1">{error}</p></div><button onClick={() => window.location.reload()} className="font-semibold underline">Coba lagi</button></div>}
          {content}
          <footer className="mt-10 flex flex-col justify-between gap-2 border-t border-slate-200 pt-5 text-xs text-slate-400 sm:flex-row">
            <span>FloodMapping · Pemetaan Kejadian Banjir Kota Pangkalpinang</span>
            <span>Data berdasarkan isi database floodmapping</span>
          </footer>
        </main>
      </div>
    </div>
  )
}

function Brand({ compact = false }) {
  return (
    <div className={`flex items-center gap-3 ${compact ? '' : 'border-b border-slate-100 px-5 py-5'}`}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-900 text-white shadow-sm"><Droplets size={21} /></span>
      <div className={compact ? 'leading-tight' : ''}>
        <p className="font-bold tracking-tight text-slate-900">FloodMapping</p>
        <p className="text-[11px] text-slate-500">Kota Pangkalpinang</p>
      </div>
    </div>
  )
}

function NavItem({ item, active, onClick }) {
  const Icon = item.icon
  return (
    <button onClick={onClick} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition ${active ? 'bg-blue-900 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}>
      <Icon size={18} strokeWidth={active ? 2.2 : 1.8} /> <span>{item.label}</span>
      {active && <ArrowUpRight size={14} className="ml-auto opacity-70" />}
    </button>
  )
}

export default App
