import { randomBytes } from 'node:crypto'
import { Router } from 'express'
import {
  ADMIN_COOKIE_NAME,
  ADMIN_SESSION_SECONDS,
  createAdminSession,
  getAdminSessionUsername,
  hashAdminPassword,
  isAdminAuthConfigured,
  verifyAdminPassword,
} from './adminAuth.js'

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const VERIFICATION_VALUES = new Set(['terverifikasi', 'belum_terverifikasi'])
const INFO_CATEGORIES = new Set(['potensi', 'kesiapsiagaan'])
const LOCATION_PRECISIONS = new Set([
  'titik_terverifikasi',
  'perkiraan_kelurahan',
  'belum_terverifikasi',
  'belum_berkoordinat',
])
const MAX_GEOJSON_FEATURES = 500
const MAX_GEOJSON_POSITIONS = 250000

function badRequest(message) {
  const error = new Error(message)
  error.status = 400
  throw error
}

function requiredText(body, key, label, maxLength) {
  const value = typeof body[key] === 'string' ? body[key].trim() : ''
  if (!value) badRequest(`${label} wajib diisi.`)
  if (value.length > maxLength) badRequest(`${label} maksimal ${maxLength} karakter.`)
  return value
}

function optionalText(body, key, label, maxLength) {
  const value = typeof body[key] === 'string' ? body[key].trim() : ''
  if (value.length > maxLength) badRequest(`${label} maksimal ${maxLength} karakter.`)
  return value || null
}

function optionalMeasurement(value, label, maximum) {
  if (value === undefined || value === null || value === '') return null
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > maximum) {
    badRequest(`${label} harus berupa angka antara 0 dan ${maximum}.`)
  }
  return parsed
}

function dateValue(value, label) {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) {
    badRequest(`${label} harus diisi dengan format YYYY-MM-DD.`)
  }
  const parsed = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    badRequest(`${label} tidak valid.`)
  }
  return value
}

function coordinateWkt(body) {
  const longitudeInput = body.longitude
  const latitudeInput = body.latitude
  const isEmpty = (value) => value === undefined || value === null || String(value).trim() === ''
  if (isEmpty(longitudeInput) && isEmpty(latitudeInput)) return null
  if (isEmpty(longitudeInput) || isEmpty(latitudeInput)) {
    badRequest('Longitude dan latitude harus diisi berpasangan.')
  }

  const longitude = Number(longitudeInput)
  const latitude = Number(latitudeInput)
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    badRequest('Longitude harus berada pada rentang -180 sampai 180.')
  }
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    badRequest('Latitude harus berada pada rentang -90 sampai 90.')
  }
  return `POINT(${longitude} ${latitude})`
}

function locationFields(body, point) {
  const precision = body.ketepatan_lokasi
    || (point ? 'belum_terverifikasi' : 'belum_berkoordinat')
  if (!LOCATION_PRECISIONS.has(precision)) badRequest('Ketepatan lokasi tidak valid.')
  if (point && precision === 'perkiraan_kelurahan') {
    badRequest('Lokasi perkiraan kelurahan harus disimpan sebagai area, bukan titik koordinat.')
  }
  if (point && precision === 'belum_berkoordinat') {
    badRequest('Status belum berkoordinat tidak sesuai dengan titik yang diisi.')
  }
  if (!point && precision === 'titik_terverifikasi') {
    badRequest('Status titik terverifikasi memerlukan pasangan longitude dan latitude.')
  }
  const source = optionalText(body, 'sumber_koordinat', 'Sumber koordinat', 500)
  if (point && !source) badRequest('Sumber titik koordinat wajib dicatat.')
  return { precision, source }
}

function verification(body) {
  const value = body.status_verifikasi || 'belum_terverifikasi'
  if (!VERIFICATION_VALUES.has(value)) badRequest('Status verifikasi tidak valid.')
  if (value === 'terverifikasi') {
    return {
      status: value,
      date: dateValue(body.tanggal_verifikasi, 'Tanggal verifikasi'),
    }
  }
  return { status: value, date: null }
}

function isValidId(value) {
  return /^\d+$/.test(String(value)) && Number(value) > 0
}

async function findRegion(pool, kecamatan, kelurahan) {
  const [rows] = await pool.execute(
    'SELECT id_wilayah FROM wilayah WHERE kecamatan = ? AND kelurahan = ? LIMIT 1',
    [kecamatan, kelurahan],
  )
  if (!rows.length) badRequest('Kecamatan dan kelurahan harus sesuai dengan daftar wilayah.')
  return rows[0].id_wilayah
}

function getCookie(req, name) {
  const prefix = `${name}=`
  const value = String(req.headers.cookie || '')
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix))
  return value ? value.slice(prefix.length) : ''
}

function sessionCookie(token, auth, maxAge = ADMIN_SESSION_SECONDS) {
  const secure = auth.secureCookie ? '; Secure' : ''
  return `${ADMIN_COOKIE_NAME}=${token}; HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=${maxAge}${secure}`
}

function requireSameOrigin(frontendOrigin) {
  return (req, res, next) => {
    const origin = req.get('origin')
    if (origin && origin !== frontendOrigin) {
      return res.status(403).json({ error: 'Permintaan admin berasal dari origin yang tidak diizinkan.' })
    }
    return next()
  }
}

function requireAdminSession(pool, auth, activeSessions) {
  return async (req, res, next) => {
    if (!isAdminAuthConfigured(auth)) {
      return res.status(503).json({ error: 'Autentikasi admin belum dikonfigurasi. Terapkan migrasi 005 dan jalankan npm run create-admin.' })
    }
    const token = getCookie(req, ADMIN_COOKIE_NAME)
    const username = getAdminSessionUsername(token, auth.sessionSecret)
    if (!username || !activeSessions.has(token)) {
      activeSessions.delete(token)
      return res.status(401).json({ error: 'Sesi administrator tidak valid atau telah berakhir.' })
    }
    try {
      const [rows] = await pool.execute(
        'SELECT id_admin, username FROM admin_users WHERE username = ? LIMIT 1',
        [username],
      )
      if (!rows.length) {
        activeSessions.delete(token)
        return res.status(401).json({ error: 'Sesi administrator tidak valid atau telah berakhir.' })
      }
      req.admin = rows[0]
      return next()
    } catch (error) {
      return next(error)
    }
  }
}

async function exists(pool, table, primaryKey, id) {
  const [rows] = await pool.execute(`SELECT ${primaryKey} FROM ${table} WHERE ${primaryKey} = ?`, [id])
  return rows.length > 0
}

function eventFields(body) {
  const date = dateValue(body.tanggal_kejadian, 'Tanggal kejadian')
  const type = requiredText(body, 'jenis_kejadian', 'Jenis kejadian', 100)
  const district = requiredText(body, 'kecamatan', 'Kecamatan', 100)
  const neighborhood = requiredText(body, 'kelurahan', 'Kelurahan', 100)
  const source = requiredText(body, 'sumber_data', 'Sumber data', 2000)
  const point = coordinateWkt(body)
  const description = optionalText(body, 'deskripsi', 'Deskripsi', 5000)
  const location = locationFields(body, point)
  const verified = verification(body)
  const height = optionalMeasurement(body.tinggi_air_cm, 'Ketinggian air', 10000)
  const impact = optionalText(body, 'dampak', 'Dampak kejadian', 5000)
  const eventStatus = body.status_kejadian || 'aktif'
  if (!['aktif', 'selesai', 'nonaktif'].includes(eventStatus)) badRequest('Status kejadian tidak valid.')
  const published = body.dipublikasikan === false || body.dipublikasikan === 0 || body.dipublikasikan === '0' ? 0 : 1
  return {
    date, type, district, neighborhood, source, point, description, location, verified,
    height, impact, eventStatus, published,
  }
}

function facilityFields(body) {
  const name = requiredText(body, 'nama_fasilitas', 'Nama fasilitas', 150)
  const type = requiredText(body, 'jenis_fasilitas', 'Jenis fasilitas', 100)
  const source = requiredText(body, 'sumber_data', 'Sumber data', 2000)
  const point = coordinateWkt(body)
  const address = optionalText(body, 'alamat', 'Alamat fasilitas', 500)
  const location = locationFields(body, point)
  return { name, type, source, point, address, location }
}

function boundaryImportFields(body) {
  const sourceName = requiredText(body, 'sumber_nama', 'Nama sumber batas', 150)
  const sourceUrl = requiredText(body, 'sumber_url', 'URL sumber batas', 500)
  let url
  try {
    url = new URL(sourceUrl)
  } catch {
    badRequest('URL sumber batas tidak valid.')
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    badRequest('URL sumber batas harus menggunakan HTTP atau HTTPS.')
  }
  const date = body.tanggal_data ? dateValue(body.tanggal_data, 'Tanggal data batas') : null
  const districtKey = requiredText(body, 'properti_kecamatan', 'Nama properti kecamatan', 100)
  const neighborhoodKey = requiredText(body, 'properti_kelurahan', 'Nama properti kelurahan', 100)
  const geojson = body.geojson
  if (geojson?.type !== 'FeatureCollection' || !Array.isArray(geojson.features) || !geojson.features.length) {
    badRequest('Berkas harus berupa GeoJSON FeatureCollection yang berisi fitur batas wilayah.')
  }
  if (geojson.features.length > MAX_GEOJSON_FEATURES) {
    badRequest(`GeoJSON maksimal berisi ${MAX_GEOJSON_FEATURES} fitur.`)
  }
  return { sourceName, sourceUrl: url.href, date, districtKey, neighborhoodKey, geojson }
}

function boundaryGeometryWkt(geometry, state) {
  if (!geometry || !['Polygon', 'MultiPolygon'].includes(geometry.type)) return null
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  if (!Array.isArray(polygons) || !polygons.length) return null

  const isPosition = (position) => {
    if (!Array.isArray(position) || ![2, 3].includes(position.length)
      || !position.every(Number.isFinite)) return false
    const [longitude, latitude] = position
    return longitude >= -180 && longitude <= 180 && latitude >= -90 && latitude <= 90
  }
  const rings = polygons.map((polygon) => {
    if (!Array.isArray(polygon) || !polygon.length) return null
    return polygon.map((ring) => {
      if (!Array.isArray(ring) || ring.length < 4 || !ring.every(isPosition)
        || ring[0][0] !== ring[ring.length - 1][0]
        || ring[0][1] !== ring[ring.length - 1][1]) return null
      state.positions += ring.length
      if (state.positions > MAX_GEOJSON_POSITIONS) return null
      return `(${ring.map(([longitude, latitude]) => `${longitude} ${latitude}`).join(',')})`
    })
  })
  if (rings.some((polygon) => !polygon || polygon.some((ring) => !ring))) return null
  return `MULTIPOLYGON(${rings.map((polygon) => `(${polygon.join(',')})`).join(',')})`
}

function informationFields(body) {
  const category = body.kategori
  if (!INFO_CATEGORIES.has(category)) badRequest('Kategori informasi harus potensi atau kesiapsiagaan.')
  const title = requiredText(body, 'judul', 'Judul', 255)
  const summary = requiredText(body, 'ringkasan', 'Ringkasan', 5000)
  const published = dateValue(body.tanggal_publikasi, 'Tanggal publikasi')
  const sourceName = requiredText(body, 'sumber_nama', 'Nama sumber', 150)
  const sourceUrl = requiredText(body, 'sumber_url', 'Tautan sumber', 500)
  let url
  try {
    url = new URL(sourceUrl)
  } catch {
    badRequest('Tautan sumber tidak valid.')
  }
  if (!['http:', 'https:'].includes(url.protocol)) badRequest('Tautan sumber harus menggunakan HTTP atau HTTPS.')

  const status = body.status_verifikasi || 'belum_terverifikasi'
  if (!['terverifikasi', 'diberitakan', 'belum_terverifikasi'].includes(status)) {
    badRequest('Status informasi tidak valid.')
  }
  const checked = body.diperiksa_pada ? dateValue(body.diperiksa_pada, 'Tanggal pemeriksaan') : null
  if (status === 'terverifikasi' && !checked) {
    badRequest('Tanggal pemeriksaan wajib diisi untuk status terverifikasi.')
  }
  return { category, title, summary, published, sourceName, sourceUrl, status, checked }
}

export function createAdminRouter(pool, options = {}) {
  const router = Router()
  const auth = options.auth
  const frontendOrigin = options.frontendOrigin || process.env.FRONTEND_ORIGIN || 'http://localhost:5173'
  const loginAttempts = new Map()
  const activeSessions = new Set()
  let dummyPasswordHash
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  router.use(requireSameOrigin(frontendOrigin))
  router.use((req, res, next) => {
    req.body = req.body || {}
    next()
  })

  router.post('/login', async (req, res, next) => {
    if (!isAdminAuthConfigured(auth)) {
      return res.status(503).json({ error: 'Autentikasi admin belum dikonfigurasi. Terapkan migrasi 005 dan jalankan npm run create-admin.' })
    }

    const username = typeof req.body.username === 'string' ? req.body.username.trim() : ''
    const password = typeof req.body.password === 'string' ? req.body.password : ''
    if (!username || !password) {
      return res.status(400).json({ error: 'Username atau email dan password wajib diisi.' })
    }
    if (username.length > 100 || password.length > 1024) {
      return res.status(400).json({ error: 'Username atau password tidak valid.' })
    }

    const ip = req.ip || req.socket.remoteAddress || 'unknown'
    const now = Date.now()
    const attempt = loginAttempts.get(ip)
    if (attempt && now - attempt.startedAt < 15 * 60 * 1000 && attempt.count >= 5) {
      res.set('Retry-After', String(Math.ceil((15 * 60 * 1000 - (now - attempt.startedAt)) / 1000)))
      return res.status(429).json({ error: 'Terlalu banyak percobaan login. Coba lagi beberapa saat.' })
    }
    const activeAttempt = attempt && now - attempt.startedAt < 15 * 60 * 1000 ? attempt : null
    loginAttempts.set(ip, {
      startedAt: activeAttempt ? activeAttempt.startedAt : now,
      count: activeAttempt ? activeAttempt.count + 1 : 1,
    })

    try {
      const [users] = await pool.execute(
        'SELECT id_admin, username, password_hash FROM admin_users WHERE username = ? LIMIT 1',
        [username],
      )
      const user = users[0]
      if (!user && !dummyPasswordHash) {
        dummyPasswordHash = hashAdminPassword(randomBytes(32).toString('base64url'))
      }
      const passwordHash = user ? user.password_hash : await dummyPasswordHash
      if (!(await verifyAdminPassword(password, passwordHash)) || !user) {
        return res.status(401).json({ error: 'Username atau password tidak sesuai.' })
      }

      loginAttempts.delete(ip)
      for (const activeToken of activeSessions) {
        if (!getAdminSessionUsername(activeToken, auth.sessionSecret)) activeSessions.delete(activeToken)
      }
      const token = createAdminSession(user.username, auth.sessionSecret)
      activeSessions.add(token)
      res.set('Set-Cookie', sessionCookie(token, auth))
      return res.json({ ok: true, username: user.username })
    } catch (error) {
      return next(error)
    }
  })

  router.post('/logout', (req, res) => {
    activeSessions.delete(getCookie(req, ADMIN_COOKIE_NAME))
    res.set('Set-Cookie', sessionCookie('', auth || {}, 0) + '; Expires=Thu, 01 Jan 1970 00:00:00 GMT')
    res.json({ ok: true })
  })

  router.use(requireAdminSession(pool, auth, activeSessions))
  router.get('/session', (req, res) => res.json({ ok: true, username: req.admin.username }))

  if (options.commandRouter) router.use('/command', options.commandRouter)

  router.get('/dashboard', async (req, res, next) => {
    try {
      const [[summary]] = await pool.query(`
        SELECT
          (SELECT COUNT(*) FROM kejadian_banjir) AS kejadian,
          (SELECT COUNT(DISTINCT kecamatan) FROM wilayah) AS kecamatan,
          (SELECT COUNT(*) FROM wilayah) AS kelurahan,
          (SELECT COUNT(*) FROM fasilitas_bencana) AS fasilitas,
          (SELECT COUNT(DISTINCT id_wilayah) FROM wilayah_geometri
            WHERE aktif = 1 AND geometri IS NOT NULL AND ST_SRID(geometri) = 4326) AS wilayah_berbatas,
          (SELECT COUNT(*) FROM wilayah w WHERE NOT EXISTS (
            SELECT 1 FROM wilayah_geometri wg
            WHERE wg.id_wilayah = w.id_wilayah AND wg.aktif = 1
              AND wg.geometri IS NOT NULL AND ST_SRID(wg.geometri) = 4326
          )) AS wilayah_tanpa_poligon,
          (SELECT COUNT(*) FROM kejadian_banjir
            WHERE lokasi IS NOT NULL AND ST_SRID(lokasi) = 4326
              AND ST_X(lokasi) BETWEEN -180 AND 180 AND ST_Y(lokasi) BETWEEN -90 AND 90) +
          (SELECT COUNT(*) FROM kejadian_banjir_lokasi
            WHERE lokasi IS NOT NULL AND ST_SRID(lokasi) = 4326
              AND ST_X(lokasi) BETWEEN -180 AND 180 AND ST_Y(lokasi) BETWEEN -90 AND 90) +
          (SELECT COUNT(*) FROM fasilitas_bencana
            WHERE lokasi IS NOT NULL AND ST_SRID(lokasi) = 4326
              AND ST_X(lokasi) BETWEEN -180 AND 180 AND ST_Y(lokasi) BETWEEN -90 AND 90) AS koordinat_valid,
          (SELECT COUNT(*) FROM kejadian_banjir
            WHERE lokasi IS NULL OR ST_SRID(lokasi) <> 4326
              OR ST_X(lokasi) NOT BETWEEN -180 AND 180 OR ST_Y(lokasi) NOT BETWEEN -90 AND 90) +
          (SELECT COUNT(*) FROM kejadian_banjir_lokasi
            WHERE lokasi IS NULL OR ST_SRID(lokasi) <> 4326
              OR ST_X(lokasi) NOT BETWEEN -180 AND 180 OR ST_Y(lokasi) NOT BETWEEN -90 AND 90) +
          (SELECT COUNT(*) FROM fasilitas_bencana
            WHERE lokasi IS NULL OR ST_SRID(lokasi) <> 4326
              OR ST_X(lokasi) NOT BETWEEN -180 AND 180 OR ST_Y(lokasi) NOT BETWEEN -90 AND 90) AS belum_berkoordinat
      `)
      const [[byYear], [byDistrict]] = await Promise.all([
        pool.query(`
          SELECT YEAR(tanggal_kejadian) AS tahun, COUNT(*) AS jumlah
          FROM kejadian_banjir
          GROUP BY YEAR(tanggal_kejadian)
          ORDER BY tahun DESC
        `),
        pool.query(`
          SELECT COALESCE(w.kecamatan, k.kecamatan, 'Belum diketahui') AS kecamatan,
            COUNT(DISTINCT k.id_kejadian) AS jumlah
          FROM kejadian_banjir k
          LEFT JOIN wilayah w ON w.id_wilayah = k.id_wilayah
          GROUP BY COALESCE(w.kecamatan, k.kecamatan, 'Belum diketahui')
          ORDER BY jumlah DESC, kecamatan
        `),
      ])
      const countRows = (rows) => rows.map((row) => ({
        ...row,
        jumlah: Number(row.jumlah),
      }))
      return res.json({
        ...Object.fromEntries(Object.entries(summary).map(([key, value]) => [key, Number(value)])),
        per_tahun: countRows(byYear),
        per_kecamatan: countRows(byDistrict),
      })
    } catch (error) {
      return next(error)
    }
  })

  router.get('/laporan/kejadian.csv', async (req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT id_kejadian, tanggal_kejadian, jenis_kejadian, kecamatan, kelurahan,
          deskripsi, status_verifikasi, ketepatan_lokasi,
          CASE WHEN lokasi IS NOT NULL AND ST_SRID(lokasi) = 4326
            AND ST_X(lokasi) BETWEEN -180 AND 180 AND ST_Y(lokasi) BETWEEN -90 AND 90
            THEN ST_X(lokasi) ELSE NULL END AS longitude,
          CASE WHEN lokasi IS NOT NULL AND ST_SRID(lokasi) = 4326
            AND ST_X(lokasi) BETWEEN -180 AND 180 AND ST_Y(lokasi) BETWEEN -90 AND 90
            THEN ST_Y(lokasi) ELSE NULL END AS latitude,
          sumber_data, sumber_koordinat
        FROM kejadian_banjir
        ORDER BY tanggal_kejadian DESC, id_kejadian DESC
      `)
      const columns = [
        'id_kejadian', 'tanggal_kejadian', 'jenis_kejadian', 'kecamatan', 'kelurahan',
        'deskripsi', 'status_verifikasi', 'ketepatan_lokasi', 'longitude', 'latitude',
        'sumber_data', 'sumber_koordinat',
      ]
      const escapeCsv = (value) => {
        let text = String(value ?? '')
        if (/^[=+\-@]/.test(text) && !/^-?\d+(?:\.\d+)?$/.test(text)) text = `'${text}`
        return `"${text.replace(/"/g, '""')}"`
      }
      const csv = [
        columns.map(escapeCsv).join(';'),
        ...rows.map((row) => columns.map((column) => escapeCsv(row[column])).join(';')),
      ].join('\r\n')
      res.set('Content-Disposition', 'attachment; filename="laporan-kejadian-banjir.csv"')
      res.type('text/csv; charset=utf-8').send(`\uFEFF${csv}`)
    } catch (error) {
      return next(error)
    }
  })

  router.get('/verifikasi', async (req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT 'kejadian' AS jenis_data, id_kejadian AS id_data,
          CONCAT(jenis_kejadian, ' · ', COALESCE(kelurahan, kecamatan, 'wilayah belum dicatat')) AS nama,
          CASE WHEN lokasi IS NULL THEN 'belum_berkoordinat'
            WHEN ST_SRID(lokasi) <> 4326 OR ST_X(lokasi) NOT BETWEEN -180 AND 180
              OR ST_Y(lokasi) NOT BETWEEN -90 AND 90 THEN 'belum_terverifikasi'
            ELSE ketepatan_lokasi END AS status_lokasi,
          sumber_data, sumber_koordinat
        FROM kejadian_banjir
        WHERE lokasi IS NULL OR ST_SRID(lokasi) <> 4326
          OR ST_X(lokasi) NOT BETWEEN -180 AND 180 OR ST_Y(lokasi) NOT BETWEEN -90 AND 90
          OR ketepatan_lokasi <> 'titik_terverifikasi' OR sumber_koordinat IS NULL
        UNION ALL
        SELECT 'fasilitas' AS jenis_data, id_fasilitas AS id_data,
          CONCAT(nama_fasilitas, ' · ', jenis_fasilitas) AS nama,
          CASE WHEN lokasi IS NULL THEN 'belum_berkoordinat'
            WHEN ST_SRID(lokasi) <> 4326 OR ST_X(lokasi) NOT BETWEEN -180 AND 180
              OR ST_Y(lokasi) NOT BETWEEN -90 AND 90 THEN 'belum_terverifikasi'
            ELSE ketepatan_lokasi END AS status_lokasi,
          sumber_data, sumber_koordinat
        FROM fasilitas_bencana
        WHERE lokasi IS NULL OR ST_SRID(lokasi) <> 4326
          OR ST_X(lokasi) NOT BETWEEN -180 AND 180 OR ST_Y(lokasi) NOT BETWEEN -90 AND 90
          OR ketepatan_lokasi <> 'titik_terverifikasi' OR sumber_koordinat IS NULL
        UNION ALL
        SELECT 'lokasi_dampak' AS jenis_data, l.id_lokasi AS id_data,
          CONCAT(l.nama_lokasi, ' · ', COALESCE(w.kelurahan, k.kelurahan, l.kecamatan_sumber, 'wilayah belum dicatat')) AS nama,
          CASE WHEN l.lokasi IS NULL THEN 'belum_berkoordinat'
            WHEN ST_SRID(l.lokasi) <> 4326 OR ST_X(l.lokasi) NOT BETWEEN -180 AND 180
              OR ST_Y(l.lokasi) NOT BETWEEN -90 AND 90 THEN 'belum_terverifikasi'
            ELSE l.ketepatan_lokasi END AS status_lokasi,
          s.sumber_url AS sumber_data, l.sumber_koordinat
        FROM kejadian_banjir_lokasi l
        JOIN kejadian_banjir k ON k.id_kejadian = l.id_kejadian
        LEFT JOIN wilayah w ON w.id_wilayah = l.id_wilayah
        LEFT JOIN kejadian_banjir_sumber s ON s.id_sumber = l.id_sumber
        WHERE l.lokasi IS NULL OR ST_SRID(l.lokasi) <> 4326
          OR ST_X(l.lokasi) NOT BETWEEN -180 AND 180 OR ST_Y(l.lokasi) NOT BETWEEN -90 AND 90
          OR l.ketepatan_lokasi <> 'titik_terverifikasi' OR l.sumber_koordinat IS NULL
        ORDER BY jenis_data, nama
      `)
      return res.json(rows)
    } catch (error) {
      return next(error)
    }
  })

  router.post('/kejadian', async (req, res) => {
    const fields = eventFields(req.body)
    const regionId = await findRegion(pool, fields.district, fields.neighborhood)
    const locationSql = fields.point ? 'ST_GeomFromText(?, 4326)' : 'NULL'
    const values = [
      fields.date, fields.type, fields.district, fields.neighborhood, fields.source,
    ]
    if (fields.point) values.push(fields.point)
    values.push(
      fields.description,
      fields.location.precision,
      fields.location.source,
      regionId,
      fields.verified.status,
      fields.verified.date,
      fields.height,
      fields.impact,
      fields.eventStatus,
      fields.published,
    )
    const [result] = await pool.execute(`
      INSERT INTO kejadian_banjir
        (tanggal_kejadian, jenis_kejadian, kecamatan, kelurahan, sumber_data, lokasi,
         deskripsi, ketepatan_lokasi, sumber_koordinat, id_wilayah,
         status_verifikasi, tanggal_verifikasi, diperbarui_pada, tinggi_air_cm, dampak,
         status_kejadian, dipublikasikan)
      VALUES (?, ?, ?, ?, ?, ${locationSql}, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, ?, ?, ?, ?)
    `, values)
    res.status(201).json({ id_kejadian: result.insertId })
  })

  router.put('/kejadian/:id', async (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'ID kejadian tidak valid.' })
    const fields = eventFields(req.body)
    const regionId = await findRegion(pool, fields.district, fields.neighborhood)
    const locationSql = fields.point ? 'ST_GeomFromText(?, 4326)' : 'NULL'
    const values = [
      fields.date, fields.type, fields.district, fields.neighborhood, fields.source,
    ]
    if (fields.point) values.push(fields.point)
    values.push(
      fields.description,
      fields.location.precision,
      fields.location.source,
      regionId,
      fields.verified.status,
      fields.verified.date,
      fields.height,
      fields.impact,
      fields.eventStatus,
      fields.published,
      Number(req.params.id),
    )
    const [result] = await pool.execute(`
      UPDATE kejadian_banjir
      SET tanggal_kejadian = ?, jenis_kejadian = ?, kecamatan = ?, kelurahan = ?,
          sumber_data = ?, lokasi = ${locationSql}, deskripsi = ?,
          ketepatan_lokasi = ?, sumber_koordinat = ?, id_wilayah = ?,
          status_verifikasi = ?, tanggal_verifikasi = ?, diperbarui_pada = CURRENT_TIMESTAMP,
          tinggi_air_cm = ?, dampak = ?, status_kejadian = ?, dipublikasikan = ?
      WHERE id_kejadian = ?
    `, values)
    if (!result.affectedRows && !(await exists(pool, 'kejadian_banjir', 'id_kejadian', Number(req.params.id)))) {
      return res.status(404).json({ error: 'Kejadian tidak ditemukan.' })
    }
    return res.json({ ok: true })
  })

  router.delete('/kejadian/:id', async (req, res, next) => {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'ID kejadian tidak valid.' })
    let connection
    try {
      connection = await pool.getConnection()
      await connection.beginTransaction()
      const eventId = Number(req.params.id)
      const [events] = await connection.execute(
        'SELECT id_kejadian FROM kejadian_banjir WHERE id_kejadian = ? FOR UPDATE',
        [eventId],
      )
      if (!events.length) {
        await connection.rollback()
        return res.status(404).json({ error: 'Kejadian tidak ditemukan.' })
      }
      await connection.execute('DELETE FROM kejadian_banjir_lokasi WHERE id_kejadian = ?', [eventId])
      await connection.execute('DELETE FROM kejadian_banjir_sumber WHERE id_kejadian = ?', [eventId])
      await connection.execute('DELETE FROM kejadian_banjir WHERE id_kejadian = ?', [eventId])
      await connection.commit()
      return res.json({ ok: true })
    } catch (error) {
      if (connection) await connection.rollback()
      if (error.code === 'ER_ROW_IS_REFERENCED_2') {
        return res.status(409).json({ error: 'Kejadian ini terhubung dengan laporan masyarakat. Lepaskan tautan laporan sebelum menghapus kejadian.' })
      }
      return next(error)
    } finally {
      if (connection) connection.release()
    }
  })

  router.post('/fasilitas', async (req, res) => {
    const fields = facilityFields(req.body)
    const locationSql = fields.point ? 'ST_GeomFromText(?, 4326)' : 'NULL'
    const values = [fields.name, fields.type, fields.source]
    if (fields.point) values.push(fields.point)
    values.push(fields.address, fields.location.precision, fields.location.source)
    const [result] = await pool.execute(`
      INSERT INTO fasilitas_bencana
        (nama_fasilitas, jenis_fasilitas, sumber_data, lokasi, alamat,
         ketepatan_lokasi, sumber_koordinat, diperbarui_pada)
      VALUES (?, ?, ?, ${locationSql}, ?, ?, ?, CURRENT_TIMESTAMP)
    `, values)
    res.status(201).json({ id_fasilitas: result.insertId })
  })

  router.put('/fasilitas/:id', async (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'ID fasilitas tidak valid.' })
    const fields = facilityFields(req.body)
    const locationSql = fields.point ? 'ST_GeomFromText(?, 4326)' : 'NULL'
    const values = [fields.name, fields.type, fields.source]
    if (fields.point) values.push(fields.point)
    values.push(fields.address, fields.location.precision, fields.location.source, Number(req.params.id))
    const [result] = await pool.execute(`
      UPDATE fasilitas_bencana
      SET nama_fasilitas = ?, jenis_fasilitas = ?, sumber_data = ?,
          lokasi = ${locationSql}, alamat = ?, ketepatan_lokasi = ?,
          sumber_koordinat = ?, diperbarui_pada = CURRENT_TIMESTAMP
      WHERE id_fasilitas = ?
    `, values)
    if (!result.affectedRows && !(await exists(pool, 'fasilitas_bencana', 'id_fasilitas', Number(req.params.id)))) {
      return res.status(404).json({ error: 'Fasilitas tidak ditemukan.' })
    }
    return res.json({ ok: true })
  })

  router.delete('/fasilitas/:id', async (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'ID fasilitas tidak valid.' })
    const [result] = await pool.execute('DELETE FROM fasilitas_bencana WHERE id_fasilitas = ?', [Number(req.params.id)])
    if (!result.affectedRows && !(await exists(pool, 'fasilitas_bencana', 'id_fasilitas', Number(req.params.id)))) {
      return res.status(404).json({ error: 'Fasilitas tidak ditemukan.' })
    }
    return res.json({ ok: true })
  })

  router.put('/wilayah/:id', async (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'ID wilayah tidak valid.' })
    const district = requiredText(req.body, 'kecamatan', 'Kecamatan', 100)
    const neighborhood = requiredText(req.body, 'kelurahan', 'Kelurahan', 100)
    const source = optionalText(req.body, 'sumber_data', 'Sumber data', 2000)
    const [result] = await pool.execute(`
      UPDATE wilayah
      SET kecamatan = ?, kelurahan = ?, sumber_data = ?, diperbarui_pada = CURRENT_TIMESTAMP
      WHERE id_wilayah = ?
    `, [district, neighborhood, source, Number(req.params.id)])
    if (!result.affectedRows && !(await exists(pool, 'wilayah', 'id_wilayah', Number(req.params.id)))) {
      return res.status(404).json({ error: 'Wilayah tidak ditemukan.' })
    }
    return res.json({ ok: true })
  })

  router.post('/informasi', async (req, res) => {
    const fields = informationFields(req.body)
    const [result] = await pool.execute(`
      INSERT INTO informasi_bencana
        (kategori, judul, ringkasan, tanggal_publikasi, sumber_nama, sumber_url,
         status_verifikasi, diperiksa_pada, diperbarui_pada)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `, [
      fields.category, fields.title, fields.summary, fields.published,
      fields.sourceName, fields.sourceUrl, fields.status, fields.checked,
    ])
    res.status(201).json({ id_informasi: result.insertId })
  })

  router.put('/informasi/:id', async (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'ID informasi tidak valid.' })
    const fields = informationFields(req.body)
    const [result] = await pool.execute(`
      UPDATE informasi_bencana
      SET kategori = ?, judul = ?, ringkasan = ?, tanggal_publikasi = ?,
          sumber_nama = ?, sumber_url = ?, status_verifikasi = ?,
          diperiksa_pada = ?, diperbarui_pada = CURRENT_TIMESTAMP
      WHERE id_informasi = ?
    `, [
      fields.category, fields.title, fields.summary, fields.published,
      fields.sourceName, fields.sourceUrl, fields.status, fields.checked, Number(req.params.id),
    ])
    if (!result.affectedRows && !(await exists(pool, 'informasi_bencana', 'id_informasi', Number(req.params.id)))) {
      return res.status(404).json({ error: 'Informasi tidak ditemukan.' })
    }
    return res.json({ ok: true })
  })

  router.post('/wilayah-geometri/impor', async (req, res, next) => {
    let connection
    try {
      const fields = boundaryImportFields(req.body)
      const state = { positions: 0 }
      const imported = []
      const unmatched = []
      const seenRegions = new Set()
      connection = await pool.getConnection()
      await connection.beginTransaction()

      for (const [index, feature] of fields.geojson.features.entries()) {
        const district = feature?.properties?.[fields.districtKey]
        const neighborhood = feature?.properties?.[fields.neighborhoodKey]
        if (typeof district !== 'string' || !district.trim()
          || typeof neighborhood !== 'string' || !neighborhood.trim()) {
          unmatched.push({ fitur: index + 1, alasan: 'Properti kecamatan/kelurahan tidak tersedia atau bukan teks.' })
          continue
        }

        const wkt = boundaryGeometryWkt(feature.geometry, state)
        if (!wkt) {
          badRequest(`Geometri fitur ${index + 1} tidak valid. Gunakan Polygon/MultiPolygon GeoJSON dengan koordinat longitude, latitude dan ring tertutup.`)
        }
        const [regions] = await connection.execute(`
          SELECT id_wilayah, kecamatan, kelurahan
          FROM wilayah
          WHERE LOWER(TRIM(kecamatan)) = LOWER(TRIM(?))
            AND LOWER(TRIM(kelurahan)) = LOWER(TRIM(?))
        `, [district.trim(), neighborhood.trim()])
        if (regions.length !== 1) {
          unmatched.push({
            fitur: index + 1,
            kecamatan: district.trim(),
            kelurahan: neighborhood.trim(),
            alasan: regions.length ? 'Nama wilayah cocok ke lebih dari satu baris.' : 'Nama kecamatan dan kelurahan tidak cocok persis dengan data wilayah.',
          })
          continue
        }

        const region = regions[0]
        if (seenRegions.has(region.id_wilayah)) {
          badRequest(`GeoJSON memuat lebih dari satu fitur untuk ${region.kelurahan}, ${region.kecamatan}.`)
        }
        seenRegions.add(region.id_wilayah)
        const [[validity]] = await connection.execute(
          'SELECT ST_SRID(ST_GeomFromText(?, 4326)) AS srid, GeometryType(ST_GeomFromText(?, 4326)) AS geom_type',
          [wkt, wkt],
        )
        if (Number(validity?.srid) !== 4326 || validity?.geom_type !== 'MULTIPOLYGON') {
          badRequest(`Geometri fitur ${index + 1} tidak dapat dibaca sebagai MULTIPOLYGON SRID 4326 oleh MariaDB.`)
        }
        await connection.execute(
          'UPDATE wilayah_geometri SET aktif = 0 WHERE id_wilayah = ? AND aktif = 1',
          [region.id_wilayah],
        )
        await connection.execute(`
          INSERT INTO wilayah_geometri
            (id_wilayah, geometri, sumber_nama, sumber_url, tanggal_data, aktif)
          VALUES (?, ST_GeomFromText(?, 4326), ?, ?, ?, 1)
        `, [region.id_wilayah, wkt, fields.sourceName, fields.sourceUrl, fields.date])
        imported.push({
          id_wilayah: region.id_wilayah,
          kecamatan: region.kecamatan,
          kelurahan: region.kelurahan,
        })
      }

      if (!imported.length) badRequest('Tidak ada fitur GeoJSON yang cocok dengan wilayah di database; tidak ada perubahan disimpan.')
      await connection.commit()
      return res.status(201).json({
        ok: true,
        tersimpan: imported.length,
        tidak_cocok: unmatched.length,
        wilayah_tersimpan: imported,
        fitur_dilewati: unmatched,
        versi_lama_dipertahankan: true,
      })
    } catch (error) {
      if (connection) await connection.rollback()
      return next(error)
    } finally {
      if (connection) connection.release()
    }
  })

  router.put('/wilayah-rawan/:id', async (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'ID wilayah rawan tidak valid.' })
    const status = req.body.status_verifikasi
    if (!['terverifikasi', 'diberitakan', 'belum_terverifikasi'].includes(status)) {
      return res.status(400).json({ error: 'Status informasi tidak valid.' })
    }
    const note = optionalText(req.body, 'catatan_pemetaan', 'Catatan', 500)
    const checked = req.body.diperiksa_pada ? dateValue(req.body.diperiksa_pada, 'Tanggal pemeriksaan') : null
    if (status === 'terverifikasi' && !checked) {
      return res.status(400).json({ error: 'Tanggal pemeriksaan wajib diisi untuk status terverifikasi.' })
    }
    const [result] = await pool.execute(`
      UPDATE wilayah_rawan_banjir
      SET status_verifikasi = ?, catatan_pemetaan = ?, diperiksa_pada = ?,
          diperbarui_pada = CURRENT_TIMESTAMP
      WHERE id_rawan = ?
    `, [status, note, checked, Number(req.params.id)])
    if (!result.affectedRows && !(await exists(pool, 'wilayah_rawan_banjir', 'id_rawan', Number(req.params.id)))) {
      return res.status(404).json({ error: 'Informasi wilayah rawan tidak ditemukan.' })
    }
    return res.json({ ok: true })
  })

  return router
}
