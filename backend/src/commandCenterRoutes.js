import { randomBytes, randomUUID } from 'node:crypto'
import { createReadStream, mkdirSync, promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import PDFDocument from 'pdfkit'
import multer from 'multer'
import { Router } from 'express'
import { createXlsxBuffer } from './xlsxExport.js'
import {
  ADMIN_SESSION_SECONDS,
  createAdminSession,
  getAdminSessionUsername,
  hashAdminPassword,
  verifyAdminPassword,
} from './adminAuth.js'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const REPORT_STATUSES = new Set([
  'menunggu_verifikasi', 'terverifikasi', 'ditolak', 'ditindaklanjuti', 'selesai',
])
const RISK_LEVELS = new Set(['rendah', 'sedang', 'tinggi'])
const ANNOUNCEMENT_CATEGORIES = new Set([
  'informasi_banjir', 'peringatan_dini', 'imbauan', 'evakuasi', 'umum',
])
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const uploadDirectory = fileURLToPath(new URL('../uploads/laporan', import.meta.url))
const MIME_EXTENSIONS = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
])

function badRequest(message) {
  const error = new Error(message)
  error.status = 400
  throw error
}

function validId(value) {
  return /^\d+$/.test(String(value)) && Number(value) > 0
}

function requiredText(body, key, label, maximum) {
  const value = typeof body[key] === 'string' ? body[key].trim() : ''
  if (!value) badRequest(`${label} wajib diisi.`)
  if (value.length > maximum) badRequest(`${label} maksimal ${maximum} karakter.`)
  return value
}

function optionalText(body, key, label, maximum) {
  const value = typeof body[key] === 'string' ? body[key].trim() : ''
  if (value.length > maximum) badRequest(`${label} maksimal ${maximum} karakter.`)
  return value || null
}

function safeUrl(value, label) {
  const urlValue = requiredText({ value }, 'value', label, 500)
  let url
  try {
    url = new URL(urlValue)
  } catch {
    badRequest(`${label} tidak valid.`)
  }
  if (!['http:', 'https:'].includes(url.protocol)) badRequest(`${label} harus menggunakan HTTP atau HTTPS.`)
  return url.href
}

function dateValue(value, label, optional = false) {
  if (optional && (value === undefined || value === null || value === '')) return null
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) badRequest(`${label} harus menggunakan format YYYY-MM-DD.`)
  const parsed = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) badRequest(`${label} tidak valid.`)
  return value
}

function dateTimeValue(value, label, optional = false) {
  if (optional && (value === undefined || value === null || value === '')) return null
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(value)) {
    badRequest(`${label} harus menggunakan tanggal dan waktu yang valid.`)
  }
  const normalized = value.length === 16 ? `${value}:00` : value
  const parsed = new Date(`${normalized}Z`)
  if (Number.isNaN(parsed.getTime())) badRequest(`${label} tidak valid.`)
  return `${normalized.replace('T', ' ')}`
}

function coordinatePoint(body) {
  const longitude = Number(body.longitude)
  const latitude = Number(body.latitude)
  if (body.longitude === '' || body.longitude === undefined || body.latitude === '' || body.latitude === undefined
    || !Number.isFinite(longitude) || !Number.isFinite(latitude)
    || longitude < -180 || longitude > 180 || latitude < -90 || latitude > 90) {
    badRequest('Titik lokasi wajib diisi dengan longitude dan latitude WGS84 yang valid.')
  }
  return { longitude, latitude, wkt: `POINT(${longitude} ${latitude})` }
}

function optionalPositiveNumber(value, label, maximum) {
  if (value === undefined || value === null || value === '') return null
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > maximum) badRequest(`${label} harus berupa angka antara 0 dan ${maximum}.`)
  return parsed
}

function getCookie(req, name) {
  const prefix = `${name}=`
  const part = String(req.headers.cookie || '').split(';').map((item) => item.trim()).find((item) => item.startsWith(prefix))
  return part ? part.slice(prefix.length) : ''
}

function cookie(name, value, secure, maxAge = ADMIN_SESSION_SECONDS) {
  return `${name}=${value}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=${maxAge}${secure ? '; Secure' : ''}`
}

function requireSameOrigin(frontendOrigin) {
  return (req, res, next) => {
    const origin = req.get('origin')
    if (origin && origin !== frontendOrigin) return res.status(403).json({ error: 'Origin permintaan tidak diizinkan.' })
    return next()
  }
}

function imageSignature(filePath, mimeType) {
  return fs.readFile(filePath).then((content) => {
    if (mimeType === 'image/jpeg') return content[0] === 0xff && content[1] === 0xd8 && content[2] === 0xff
    if (mimeType === 'image/png') {
      return content.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    }
    return mimeType === 'image/webp'
      && content.toString('ascii', 0, 4) === 'RIFF'
      && content.toString('ascii', 8, 12) === 'WEBP'
  })
}

function reportUpload() {
  mkdirSync(uploadDirectory, { recursive: true })
  const storage = multer.diskStorage({
    destination: uploadDirectory,
    filename: (_req, file, done) => done(null, `${randomUUID()}${MIME_EXTENSIONS.get(file.mimetype) || '.upload'}`),
  })
  return multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, done) => {
      if (!MIME_EXTENSIONS.has(file.mimetype)) return done(new Error('Foto harus berformat JPEG, PNG, atau WebP dan maksimal 5 MB.'))
      return done(null, true)
    },
  })
}

function parseGeometry(geometry) {
  if (!geometry || !['Polygon', 'MultiPolygon'].includes(geometry.type)) {
    badRequest('Area rawan harus berupa Polygon atau MultiPolygon GeoJSON.')
  }
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  let positions = 0
  const converted = polygons.map((polygon) => {
    if (!Array.isArray(polygon) || !polygon.length) badRequest('Cincin polygon tidak valid.')
    return polygon.map((ring) => {
      if (!Array.isArray(ring) || ring.length < 4) badRequest('Setiap cincin polygon harus berisi minimal empat titik.')
      const points = ring.map((point) => {
        if (!Array.isArray(point) || point.length < 2) badRequest('Koordinat polygon tidak valid.')
        const [longitude, latitude] = point
        if (!Number.isFinite(longitude) || !Number.isFinite(latitude)
          || longitude < -180 || longitude > 180 || latitude < -90 || latitude > 90) {
          badRequest('Koordinat polygon harus berurutan longitude, latitude dalam WGS84.')
        }
        positions += 1
        if (positions > 100000) badRequest('Area rawan terlalu besar.')
        return `${longitude} ${latitude}`
      })
      if (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]) {
        badRequest('Cincin polygon harus tertutup.')
      }
      return `(${points.join(',')})`
    })
  })
  return `MULTIPOLYGON(${converted.map((polygon) => `(${polygon.join(',')})`).join(',')})`
}

function reportUploadMiddleware(upload) {
  return (req, res, next) => upload.single('foto')(req, res, (error) => {
    if (!error) return next()
    const status = error.code === 'LIMIT_FILE_SIZE' || error.code === 'LIMIT_FILE_COUNT' ? 400 : 400
    return res.status(status).json({ error: error.message || 'Foto laporan tidak dapat diproses.' })
  })
}

function appendAdminHistory(connection, reportId, previousStatus, newStatus, adminId, publicMessage, internalNote) {
  return connection.execute(`
    INSERT INTO citizen_report_history
      (id_laporan, status_sebelumnya, status_baru, jenis_pelaku, id_admin, pesan_publik, catatan_internal)
    VALUES (?, ?, ?, 'admin', ?, ?, ?)
  `, [reportId, previousStatus, newStatus, adminId, publicMessage, internalNote])
}

async function writeAdminActivity(pool, adminId, action, entity, entityId, summary) {
  await pool.execute(`
    INSERT INTO admin_activity (id_admin, tindakan, entitas, id_entitas, ringkasan)
    VALUES (?, ?, ?, ?, ?)
  `, [adminId || null, action, entity, entityId ? String(entityId).slice(0, 80) : null, summary.slice(0, 500)])
}

function addDateFilter(query, values, field, start, end) {
  if (start) {
    query.push(`${field} >= ?`)
    values.push(start)
  }
  if (end) {
    query.push(`${field} < DATE_ADD(?, INTERVAL 1 DAY)`)
    values.push(end)
  }
}

function exportColumnValue(value) {
  if (value instanceof Date) return value.toISOString()
  return value ?? ''
}

async function exportRows(pool, type, start, end) {
  const values = []
  const conditions = []
  const tables = {
    kejadian: {
      date: 'k.tanggal_kejadian',
      sql: `SELECT k.id_kejadian, k.tanggal_kejadian, k.jenis_kejadian, k.kecamatan, k.kelurahan,
        k.status_verifikasi, k.status_kejadian, k.tinggi_air_cm, k.dampak, k.sumber_data
        FROM kejadian_banjir k`,
    },
    laporan: {
      date: 'r.waktu_kejadian',
      sql: `SELECT r.kode_laporan, r.judul, r.waktu_kejadian, r.kecamatan, r.kelurahan,
        r.status, r.tinggi_air_cm
        FROM citizen_reports r`,
    },
    fasilitas: {
      date: null,
      sql: `SELECT f.nama_fasilitas, f.jenis_fasilitas, f.alamat, fc.kontak, fc.kapasitas,
        fc.status_ketersediaan, f.sumber_data
        FROM fasilitas_bencana f LEFT JOIN fasilitas_command_center fc ON fc.id_fasilitas = f.id_fasilitas`,
    },
    kerawanan: {
      date: 'a.tanggal_data',
      sql: `SELECT a.kecamatan, a.kelurahan, a.tingkat_kerawanan, a.deskripsi,
        a.sumber_nama, a.sumber_url, a.dipublikasikan
        FROM wilayah_rawan_area a`,
    },
  }
  const selection = tables[type]
  if (!selection) badRequest('Jenis laporan ekspor tidak dikenal.')
  if (selection.date) addDateFilter(conditions, values, selection.date, start, end)
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
  const [rows] = await pool.execute(`${selection.sql} ${where} ORDER BY 1 LIMIT 10000`, values)
  return rows
}

export function createCommandCenterRouters(pool, options = {}) {
  const publicRouter = Router()
  const adminRouter = Router()
  const userAuth = options.userAuth || options.auth || {}
  const frontendOrigin = options.frontendOrigin || process.env.FRONTEND_ORIGIN || 'http://localhost:5173'
  const activeUsers = new Set()
  const attempts = new Map()
  const upload = reportUpload()

  function userSession(req, res, next) {
    const token = getCookie(req, 'floodmapping_user')
    const email = getAdminSessionUsername(token, userAuth.sessionSecret)
    if (!email || !activeUsers.has(token)) {
      activeUsers.delete(token)
      return res.status(401).json({ error: 'Silakan masuk ke akun masyarakat terlebih dahulu.' })
    }
    pool.execute(
      'SELECT id_pengguna, nama, email, status FROM citizen_users WHERE email = ? LIMIT 1',
      [email],
    ).then(([rows]) => {
      const user = rows[0]
      if (!user || user.status !== 'aktif') {
        activeUsers.delete(token)
        return res.status(401).json({ error: 'Akun masyarakat tidak aktif atau sesi telah berakhir.' })
      }
      req.citizen = user
      return next()
    }).catch(next)
  }

  async function createUserSession(req, res, user) {
    const token = createAdminSession(user.email, userAuth.sessionSecret)
    activeUsers.add(token)
    res.set('Set-Cookie', cookie('floodmapping_user', token, userAuth.secureCookie))
    return { ok: true, id_pengguna: user.id_pengguna, nama: user.nama, email: user.email }
  }

  publicRouter.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  publicRouter.use(requireSameOrigin(frontendOrigin))

  publicRouter.post('/akun/daftar', async (req, res, next) => {
    if (Buffer.byteLength(userAuth.sessionSecret || '', 'utf8') < 32) {
      return res.status(503).json({ error: 'Autentikasi akun masyarakat belum dikonfigurasi. Atur USER_SESSION_SECRET minimal 32 byte.' })
    }
    const name = requiredText(req.body, 'nama', 'Nama', 150)
    const email = requiredText(req.body, 'email', 'Email', 191).toLowerCase()
    const password = typeof req.body.password === 'string' ? req.body.password : ''
    if (!EMAIL_PATTERN.test(email)) return res.status(400).json({ error: 'Format email tidak valid.' })
    if (password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
      return res.status(400).json({ error: 'Password harus minimal 12 karakter dan maksimal 72 byte UTF-8.' })
    }
    const key = req.ip || req.socket.remoteAddress || 'unknown'
    const last = attempts.get(`signup:${key}`)
    if (last && Date.now() - last < 60_000) return res.status(429).json({ error: 'Tunggu satu menit sebelum mencoba mendaftar kembali.' })
    attempts.set(`signup:${key}`, Date.now())

    try {
      const passwordHash = await hashAdminPassword(password)
      const [result] = await pool.execute(
        'INSERT INTO citizen_users (nama, email, password_hash) VALUES (?, ?, ?)',
        [name, email, passwordHash],
      )
      const user = { id_pengguna: result.insertId, nama: name, email }
      res.status(201).json(await createUserSession(req, res, user))
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Email sudah terdaftar.' })
      return next(error)
    }
  })

  publicRouter.post('/akun/login', async (req, res, next) => {
    if (Buffer.byteLength(userAuth.sessionSecret || '', 'utf8') < 32) {
      return res.status(503).json({ error: 'Autentikasi akun masyarakat belum dikonfigurasi. Atur USER_SESSION_SECRET minimal 32 byte.' })
    }
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    const password = typeof req.body.password === 'string' ? req.body.password : ''
    if (!email || !password || email.length > 191 || Buffer.byteLength(password, 'utf8') > 1024) {
      return res.status(400).json({ error: 'Email dan password wajib diisi.' })
    }
    const key = req.ip || req.socket.remoteAddress || 'unknown'
    const now = Date.now()
    const attempt = attempts.get(`login:${key}`)
    if (attempt && now - attempt.started < 15 * 60_000 && attempt.count >= 5) {
      res.set('Retry-After', String(Math.ceil((15 * 60_000 - (now - attempt.started)) / 1000)))
      return res.status(429).json({ error: 'Terlalu banyak percobaan masuk. Coba lagi beberapa saat.' })
    }
    attempts.set(`login:${key}`, {
      started: attempt && now - attempt.started < 15 * 60_000 ? attempt.started : now,
      count: attempt && now - attempt.started < 15 * 60_000 ? attempt.count + 1 : 1,
    })
    try {
      const [rows] = await pool.execute(
        'SELECT id_pengguna, nama, email, password_hash, status FROM citizen_users WHERE email = ? LIMIT 1',
        [email],
      )
      const user = rows[0]
      if (!user || user.status !== 'aktif' || !(await verifyAdminPassword(password, user.password_hash))) {
        return res.status(401).json({ error: 'Email atau password tidak sesuai.' })
      }
      attempts.delete(`login:${key}`)
      res.json(await createUserSession(req, res, user))
    } catch (error) {
      return next(error)
    }
  })

  publicRouter.post('/akun/logout', (req, res) => {
    activeUsers.delete(getCookie(req, 'floodmapping_user'))
    res.set('Set-Cookie', `${cookie('floodmapping_user', '', userAuth.secureCookie, 0)}; Expires=Thu, 01 Jan 1970 00:00:00 GMT`)
    res.json({ ok: true })
  })

  publicRouter.get('/akun/session', userSession, (req, res) => {
    res.json({ id_pengguna: req.citizen.id_pengguna, nama: req.citizen.nama, email: req.citizen.email })
  })

  publicRouter.get('/pengumuman', async (_req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT id_pengumuman, kategori, prioritas, judul, isi, mulai_publikasi, akhir_publikasi
        FROM admin_announcements
        WHERE status = 'terbit'
          AND (mulai_publikasi IS NULL OR mulai_publikasi <= CURRENT_TIMESTAMP)
          AND (akhir_publikasi IS NULL OR akhir_publikasi >= CURRENT_TIMESTAMP)
        ORDER BY FIELD(prioritas, 'tinggi', 'sedang', 'rendah'), mulai_publikasi DESC, id_pengumuman DESC
      `)
      res.json(rows)
    } catch (error) {
      next(error)
    }
  })

  publicRouter.get('/area-rawan', async (_req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT id_area, id_wilayah, kecamatan, kelurahan, tingkat_kerawanan, deskripsi,
          sumber_nama, sumber_url, tanggal_data, ST_AsGeoJSON(geometri) AS geometri_geojson
        FROM wilayah_rawan_area
        WHERE dipublikasikan = 1 AND ST_SRID(geometri) = 4326
        ORDER BY FIELD(tingkat_kerawanan, 'tinggi', 'sedang', 'rendah'), kecamatan, kelurahan
      `)
      res.json(rows)
    } catch (error) {
      next(error)
    }
  })

  publicRouter.post('/laporan', userSession, reportUploadMiddleware(upload), async (req, res, next) => {
    let keepFile = false
    let connection
    try {
      const title = requiredText(req.body, 'judul', 'Judul laporan', 200)
      const description = requiredText(req.body, 'deskripsi', 'Deskripsi', 10000)
      const occurredAt = dateTimeValue(req.body.waktu_kejadian, 'Waktu kejadian')
      const point = coordinatePoint(req.body)
      const waterLevel = optionalPositiveNumber(req.body.tinggi_air_cm, 'Perkiraan ketinggian air', 10000)
      const district = optionalText(req.body, 'kecamatan', 'Kecamatan', 100)
      const neighborhood = optionalText(req.body, 'kelurahan', 'Kelurahan', 100)
      if ((district && !neighborhood) || (!district && neighborhood)) badRequest('Kecamatan dan kelurahan harus dipilih berpasangan.')
      if (req.file && !(await imageSignature(req.file.path, req.file.mimetype))) {
        badRequest('Isi berkas tidak sesuai dengan format gambar yang diizinkan.')
      }

      const reportCode = `FM-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString('hex').toUpperCase()}`
      connection = await pool.getConnection()
      await connection.beginTransaction()
      const [result] = await connection.execute(`
        INSERT INTO citizen_reports
          (kode_laporan, id_pengguna, judul, deskripsi, waktu_kejadian, tinggi_air_cm,
           kecamatan, kelurahan, lokasi, kunci_foto)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ST_GeomFromText(?, 4326), ?)
      `, [
        reportCode, req.citizen.id_pengguna, title, description, occurredAt, waterLevel,
        district, neighborhood, point.wkt, req.file?.filename || null,
      ])
      await connection.execute(`
        INSERT INTO citizen_report_history
          (id_laporan, status_sebelumnya, status_baru, jenis_pelaku, pesan_publik)
        VALUES (?, NULL, 'menunggu_verifikasi', 'masyarakat', 'Laporan diterima dan menunggu verifikasi.')
      `, [result.insertId])
      await connection.execute(`
        INSERT INTO admin_notifications (kategori, judul, isi, id_laporan)
        VALUES ('laporan_baru', 'Laporan masyarakat baru', ?, ?)
      `, [`Laporan ${reportCode} menunggu verifikasi.`, result.insertId])
      await connection.commit()
      keepFile = true
      res.status(201).json({ id_laporan: result.insertId, kode_laporan: reportCode, status: 'menunggu_verifikasi' })
    } catch (error) {
      if (connection) await connection.rollback()
      return next(error)
    } finally {
      if (connection) connection.release()
      if (req.file && !keepFile) {
        await fs.unlink(req.file.path).catch((error) => {
          if (error.code !== 'ENOENT') console.error('Gagal menghapus unggahan laporan yang tidak tersimpan:', error.message)
        })
      }
    }
  })

  publicRouter.get('/laporan/saya', userSession, async (req, res, next) => {
    try {
      const [reports] = await pool.execute(`
        SELECT id_laporan, kode_laporan, judul, deskripsi, waktu_kejadian, tinggi_air_cm,
          kecamatan, kelurahan, status, alasan_penolakan, catatan_tindak_lanjut, dibuat_pada,
          CASE WHEN lokasi IS NOT NULL AND ST_SRID(lokasi) = 4326
            AND ST_X(lokasi) BETWEEN -180 AND 180 AND ST_Y(lokasi) BETWEEN -90 AND 90
            THEN ST_X(lokasi) ELSE NULL END AS longitude,
          CASE WHEN lokasi IS NOT NULL AND ST_SRID(lokasi) = 4326
            AND ST_X(lokasi) BETWEEN -180 AND 180 AND ST_Y(lokasi) BETWEEN -90 AND 90
            THEN ST_Y(lokasi) ELSE NULL END AS latitude,
          kunci_foto
        FROM citizen_reports WHERE id_pengguna = ?
        ORDER BY dibuat_pada DESC, id_laporan DESC
      `, [req.citizen.id_pengguna])
      const ids = reports.map((report) => report.id_laporan)
      const history = ids.length ? (await pool.execute(`
        SELECT id_laporan, status_sebelumnya, status_baru, pesan_publik, dibuat_pada
        FROM citizen_report_history
        WHERE id_laporan IN (${ids.map(() => '?').join(',')})
        ORDER BY dibuat_pada, id_riwayat
      `, ids))[0] : []
      const historyByReport = new Map()
      for (const entry of history) {
        const rows = historyByReport.get(entry.id_laporan) || []
        rows.push(entry)
        historyByReport.set(entry.id_laporan, rows)
      }
      res.json(reports.map(({ kunci_foto, ...report }) => ({
        ...report,
        foto_tersedia: Boolean(kunci_foto),
        riwayat: historyByReport.get(report.id_laporan) || [],
      })))
    } catch (error) {
      next(error)
    }
  })

  async function sendReportImage(reportId, userId, res, next) {
    try {
      const [rows] = await pool.execute(
        'SELECT kunci_foto FROM citizen_reports WHERE id_laporan = ? AND id_pengguna = ? LIMIT 1',
        [reportId, userId],
      )
      if (!rows.length || !rows[0].kunci_foto) return res.status(404).json({ error: 'Foto laporan tidak ditemukan.' })
      const filePath = path.resolve(uploadDirectory, rows[0].kunci_foto)
      if (path.dirname(filePath) !== path.resolve(uploadDirectory)) return res.status(404).json({ error: 'Foto laporan tidak ditemukan.' })
      res.set('Cache-Control', 'private, no-store')
      res.type(path.extname(filePath))
      return createReadStream(filePath).on('error', next).pipe(res)
    } catch (error) {
      return next(error)
    }
  }

  publicRouter.get('/laporan/:id/foto', userSession, (req, res, next) => {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'ID laporan tidak valid.' })
    return sendReportImage(Number(req.params.id), req.citizen.id_pengguna, res, next)
  })

  adminRouter.use((req, res, next) => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next()
    res.once('finish', () => {
      if (res.statusCode < 200 || res.statusCode >= 400) return
      const pathParts = req.path.split('/').filter(Boolean)
      const action = ({ POST: 'menambah', PUT: 'mengubah', PATCH: 'memperbarui', DELETE: 'menghapus' })[req.method]
      const entity = pathParts[0] || 'data'
      const entityId = pathParts.find((part) => /^\d+$/.test(part)) || null
      writeAdminActivity(
        pool,
        req.admin?.id_admin,
        action,
        entity,
        entityId,
        `${action} ${entity}${entityId ? ` #${entityId}` : ''}`,
      ).catch((error) => console.error('Gagal mencatat aktivitas admin:', error.message))
    })
    return next()
  })

  adminRouter.get('/dashboard', async (_req, res, next) => {
    try {
      const [[summary]] = await pool.query(`
        SELECT
          (SELECT COUNT(*) FROM kejadian_banjir) AS kejadian,
          (SELECT COUNT(*) FROM wilayah_rawan_area WHERE dipublikasikan = 1) AS area_rawan,
          (SELECT COUNT(*) FROM citizen_reports) AS laporan,
          (SELECT COUNT(*) FROM citizen_reports WHERE status = 'menunggu_verifikasi') AS menunggu_verifikasi,
          (SELECT COUNT(*) FROM citizen_reports WHERE status = 'terverifikasi') AS terverifikasi,
          (SELECT COUNT(*) FROM citizen_reports WHERE status IN ('ditindaklanjuti', 'selesai')) AS ditindaklanjuti,
          (SELECT COUNT(*) FROM fasilitas_bencana) AS fasilitas,
          (SELECT COUNT(*) FROM admin_notifications WHERE dibaca_pada IS NULL) AS notifikasi_belum_dibaca,
          (SELECT COUNT(*) FROM admin_activity WHERE dibuat_pada >= CURRENT_DATE) AS aktivitas_hari_ini
      `)
      const [[monthly], [recentReports], [activities], [tasks]] = await Promise.all([
        pool.query(`
          SELECT DATE_FORMAT(tanggal_kejadian, '%Y-%m') AS periode, COUNT(*) AS jumlah
          FROM kejadian_banjir
          WHERE tanggal_kejadian >= DATE_SUB(CURRENT_DATE, INTERVAL 11 MONTH)
          GROUP BY periode ORDER BY periode
        `),
        pool.query(`
          SELECT id_laporan, kode_laporan, judul, status, kecamatan, kelurahan, dibuat_pada
          FROM citizen_reports ORDER BY dibuat_pada DESC LIMIT 6
        `),
        pool.query(`
          SELECT tindakan, entitas, id_entitas, ringkasan, dibuat_pada
          FROM admin_activity ORDER BY dibuat_pada DESC LIMIT 8
        `),
        pool.query(`
          SELECT
            (SELECT COUNT(*) FROM citizen_reports WHERE status = 'menunggu_verifikasi') AS verifikasi_laporan,
            (SELECT COUNT(*) FROM kejadian_banjir WHERE lokasi IS NULL OR ST_SRID(lokasi) <> 4326) AS lokasi_perlu_diperiksa,
            (SELECT COUNT(*) FROM fasilitas_bencana WHERE lokasi IS NULL OR ST_SRID(lokasi) <> 4326) AS fasilitas_tanpa_koordinat
        `),
      ])
      res.json({
        ...Object.fromEntries(Object.entries(summary).map(([key, value]) => [key, Number(value || 0)])),
        per_bulan: monthly.map((row) => ({ periode: row.periode, jumlah: Number(row.jumlah) })),
        laporan_terbaru: recentReports,
        aktivitas_terbaru: activities,
        pekerjaan: Object.fromEntries(Object.entries(tasks[0]).map(([key, value]) => [key, Number(value || 0)])),
      })
    } catch (error) {
      next(error)
    }
  })

  adminRouter.get('/kejadian', async (_req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT k.id_kejadian, k.tanggal_kejadian, k.jenis_kejadian, k.kecamatan, k.kelurahan,
          k.sumber_data, k.deskripsi, k.tinggi_air_cm, k.dampak, k.status_kejadian,
          k.dipublikasikan, k.status_verifikasi, k.tanggal_verifikasi, k.id_wilayah,
          k.ketepatan_lokasi, k.sumber_koordinat,
          CASE WHEN k.lokasi IS NOT NULL AND ST_SRID(k.lokasi) = 4326
            AND ST_X(k.lokasi) BETWEEN -180 AND 180 AND ST_Y(k.lokasi) BETWEEN -90 AND 90
            THEN ST_X(k.lokasi) ELSE NULL END AS longitude,
          CASE WHEN k.lokasi IS NOT NULL AND ST_SRID(k.lokasi) = 4326
            AND ST_X(k.lokasi) BETWEEN -180 AND 180 AND ST_Y(k.lokasi) BETWEEN -90 AND 90
            THEN ST_Y(k.lokasi) ELSE NULL END AS latitude
        FROM kejadian_banjir k
        ORDER BY k.tanggal_kejadian DESC, k.id_kejadian DESC
      `)
      res.json(rows)
    } catch (error) {
      next(error)
    }
  })

  adminRouter.get('/laporan', async (req, res, next) => {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status : ''
      if (status && !REPORT_STATUSES.has(status)) badRequest('Filter status laporan tidak valid.')
      const values = []
      const condition = status ? 'WHERE r.status = ?' : ''
      if (status) values.push(status)
      const [rows] = await pool.execute(`
        SELECT r.id_laporan, r.kode_laporan, r.judul, r.deskripsi, r.waktu_kejadian,
          r.tinggi_air_cm, r.kecamatan, r.kelurahan, r.status, r.alasan_penolakan,
          r.catatan_tindak_lanjut, r.catatan_internal, r.dibuat_pada, r.kunci_foto,
          u.id_pengguna, u.nama AS nama_pelapor, u.email AS email_pelapor,
          CASE WHEN ST_SRID(r.lokasi) = 4326 AND ST_X(r.lokasi) BETWEEN -180 AND 180
            AND ST_Y(r.lokasi) BETWEEN -90 AND 90 THEN ST_X(r.lokasi) ELSE NULL END AS longitude,
          CASE WHEN ST_SRID(r.lokasi) = 4326 AND ST_X(r.lokasi) BETWEEN -180 AND 180
            AND ST_Y(r.lokasi) BETWEEN -90 AND 90 THEN ST_Y(r.lokasi) ELSE NULL END AS latitude,
          (SELECT e.id_kejadian FROM kejadian_laporan e WHERE e.id_laporan = r.id_laporan LIMIT 1) AS id_kejadian_terkait
        FROM citizen_reports r
        JOIN citizen_users u ON u.id_pengguna = r.id_pengguna
        ${condition}
        ORDER BY FIELD(r.status, 'menunggu_verifikasi', 'terverifikasi', 'ditolak', 'ditindaklanjuti', 'selesai'),
          r.dibuat_pada DESC
      `, values)
      res.json(rows.map(({ kunci_foto, ...row }) => ({ ...row, foto_tersedia: Boolean(kunci_foto) })))
    } catch (error) {
      next(error)
    }
  })

  adminRouter.get('/laporan/:id', async (req, res, next) => {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'ID laporan tidak valid.' })
    try {
      const [[rows], [history]] = await Promise.all([
        pool.execute(`
          SELECT r.id_laporan, r.kode_laporan, r.judul, r.deskripsi, r.waktu_kejadian,
            r.tinggi_air_cm, r.kecamatan, r.kelurahan, r.status, r.alasan_penolakan,
            r.catatan_tindak_lanjut, r.catatan_internal, r.dibuat_pada, r.kunci_foto,
            u.id_pengguna, u.nama AS nama_pelapor, u.email AS email_pelapor,
            (SELECT l.id_kejadian FROM kejadian_laporan l WHERE l.id_laporan = r.id_laporan LIMIT 1) AS id_kejadian_terkait,
            CASE WHEN ST_SRID(r.lokasi) = 4326 AND ST_X(r.lokasi) BETWEEN -180 AND 180
              AND ST_Y(r.lokasi) BETWEEN -90 AND 90 THEN ST_X(r.lokasi) ELSE NULL END AS longitude,
            CASE WHEN ST_SRID(r.lokasi) = 4326 AND ST_X(r.lokasi) BETWEEN -180 AND 180
              AND ST_Y(r.lokasi) BETWEEN -90 AND 90 THEN ST_Y(r.lokasi) ELSE NULL END AS latitude
          FROM citizen_reports r JOIN citizen_users u ON u.id_pengguna = r.id_pengguna
          WHERE r.id_laporan = ? LIMIT 1
        `, [Number(req.params.id)]),
        pool.execute(`
          SELECT h.status_sebelumnya, h.status_baru, h.jenis_pelaku, h.pesan_publik,
            h.catatan_internal, h.dibuat_pada, a.username AS nama_admin
          FROM citizen_report_history h LEFT JOIN admin_users a ON a.id_admin = h.id_admin
          WHERE h.id_laporan = ? ORDER BY h.dibuat_pada, h.id_riwayat
        `, [Number(req.params.id)]),
      ])
      if (!rows.length) return res.status(404).json({ error: 'Laporan tidak ditemukan.' })
      const { kunci_foto, ...report } = rows[0]
      res.json({ ...report, foto_tersedia: Boolean(kunci_foto), riwayat: history })
    } catch (error) {
      next(error)
    }
  })

  adminRouter.get('/laporan/:id/foto', async (req, res, next) => {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'ID laporan tidak valid.' })
    try {
      const [rows] = await pool.execute('SELECT kunci_foto FROM citizen_reports WHERE id_laporan = ? LIMIT 1', [Number(req.params.id)])
      if (!rows.length || !rows[0].kunci_foto) return res.status(404).json({ error: 'Foto laporan tidak ditemukan.' })
      const filePath = path.resolve(uploadDirectory, rows[0].kunci_foto)
      if (path.dirname(filePath) !== path.resolve(uploadDirectory)) return res.status(404).json({ error: 'Foto laporan tidak ditemukan.' })
      res.set('Cache-Control', 'private, no-store')
      res.type(path.extname(filePath))
      return createReadStream(filePath).on('error', next).pipe(res)
    } catch (error) {
      return next(error)
    }
  })

  adminRouter.patch('/laporan/:id/status', async (req, res, next) => {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'ID laporan tidak valid.' })
    const status = req.body.status
    if (!REPORT_STATUSES.has(status)) return res.status(400).json({ error: 'Status laporan tidak valid.' })
    const publicMessage = optionalText(req.body, 'pesan_publik', 'Pesan untuk pelapor', 1000)
    const internalNote = optionalText(req.body, 'catatan_internal', 'Catatan internal', 5000)
    if (status === 'ditolak' && !publicMessage) return res.status(400).json({ error: 'Alasan penolakan yang dapat dilihat pelapor wajib diisi.' })
    let connection
    try {
      connection = await pool.getConnection()
      await connection.beginTransaction()
      const [rows] = await connection.execute(
        'SELECT id_laporan, status, kode_laporan FROM citizen_reports WHERE id_laporan = ? FOR UPDATE',
        [Number(req.params.id)],
      )
      if (!rows.length) {
        await connection.rollback()
        return res.status(404).json({ error: 'Laporan tidak ditemukan.' })
      }
      const previousStatus = rows[0].status
      const [result] = await connection.execute(`
        UPDATE citizen_reports
        SET status = ?,
          alasan_penolakan = CASE WHEN ? = 'ditolak' THEN ? ELSE alasan_penolakan END,
          catatan_tindak_lanjut = CASE WHEN ? IN ('ditindaklanjuti', 'selesai')
            THEN COALESCE(?, catatan_tindak_lanjut) ELSE catatan_tindak_lanjut END,
          catatan_internal = COALESCE(?, catatan_internal),
          diperbarui_pada = CURRENT_TIMESTAMP
        WHERE id_laporan = ?
      `, [
        status,
        status,
        status === 'ditolak' ? publicMessage : null,
        status,
        publicMessage,
        internalNote,
        Number(req.params.id),
      ])
      await appendAdminHistory(connection, req.params.id, previousStatus, status, req.admin.id_admin, publicMessage, internalNote)
      await connection.execute(`
        INSERT INTO admin_notifications (kategori, judul, isi, id_laporan, id_admin)
        VALUES ('status_laporan', 'Status laporan diperbarui', ?, ?, ?)
      `, [`Laporan ${rows[0].kode_laporan} berubah menjadi ${status}.`, req.params.id, req.admin.id_admin])
      await connection.commit()
      return res.json({ ok: true, status, affected: result.affectedRows })
    } catch (error) {
      if (connection) await connection.rollback()
      return next(error)
    } finally {
      if (connection) connection.release()
    }
  })

  adminRouter.post('/laporan/:id/kejadian', async (req, res, next) => {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'ID laporan tidak valid.' })
    let connection
    try {
      connection = await pool.getConnection()
      await connection.beginTransaction()
      const [rows] = await connection.execute(`
        SELECT r.*, ST_X(r.lokasi) AS longitude, ST_Y(r.lokasi) AS latitude
        FROM citizen_reports r WHERE r.id_laporan = ? FOR UPDATE
      `, [Number(req.params.id)])
      if (!rows.length) {
        await connection.rollback()
        return res.status(404).json({ error: 'Laporan tidak ditemukan.' })
      }
      const report = rows[0]
      if (report.status !== 'terverifikasi') badRequest('Laporan harus berstatus terverifikasi sebelum dijadikan kejadian.')
      const [linked] = await connection.execute('SELECT id_kejadian FROM kejadian_laporan WHERE id_laporan = ?', [report.id_laporan])
      if (linked.length) badRequest('Laporan ini sudah terhubung ke data kejadian.')
      let regionId = null
      if (report.kecamatan && report.kelurahan) {
        const [regions] = await connection.execute(
          'SELECT id_wilayah FROM wilayah WHERE kecamatan = ? AND kelurahan = ? LIMIT 1',
          [report.kecamatan, report.kelurahan],
        )
        regionId = regions[0]?.id_wilayah || null
      }
      const source = `Laporan masyarakat ${report.kode_laporan}`
      const [eventResult] = await connection.execute(`
        INSERT INTO kejadian_banjir
          (tanggal_kejadian, jenis_kejadian, kecamatan, kelurahan, sumber_data, lokasi,
           deskripsi, ketepatan_lokasi, sumber_koordinat, id_wilayah, status_verifikasi,
           tanggal_verifikasi, diperbarui_pada, tinggi_air_cm, dampak, status_kejadian, dipublikasikan)
        VALUES (DATE(?), ?, ?, ?, ?, ST_GeomFromText(?, 4326), ?, 'belum_terverifikasi',
          'Laporan masyarakat dengan lokasi peta; perlu pemeriksaan sumber independen.',
          ?, 'terverifikasi', CURRENT_DATE, CURRENT_TIMESTAMP, ?, ?, 'aktif', 1)
      `, [
        report.waktu_kejadian, 'Laporan banjir masyarakat', report.kecamatan, report.kelurahan,
        source, `POINT(${report.longitude} ${report.latitude})`, report.deskripsi,
        regionId, report.tinggi_air_cm, report.catatan_tindak_lanjut,
      ])
      await connection.execute(
        'INSERT INTO kejadian_laporan (id_kejadian, id_laporan, id_admin) VALUES (?, ?, ?)',
        [eventResult.insertId, report.id_laporan, req.admin.id_admin],
      )
      await connection.commit()
      return res.status(201).json({ ok: true, id_kejadian: eventResult.insertId })
    } catch (error) {
      if (connection) await connection.rollback()
      return next(error)
    } finally {
      if (connection) connection.release()
    }
  })

  adminRouter.delete('/laporan/:id/kejadian', async (req, res, next) => {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'ID laporan tidak valid.' })
    try {
      const [result] = await pool.execute('DELETE FROM kejadian_laporan WHERE id_laporan = ?', [Number(req.params.id)])
      if (!result.affectedRows) return res.status(404).json({ error: 'Tautan kejadian tidak ditemukan.' })
      res.json({ ok: true })
    } catch (error) {
      next(error)
    }
  })

  adminRouter.get('/risiko', async (_req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT id_area, id_wilayah, kecamatan, kelurahan, tingkat_kerawanan,
          deskripsi, sumber_nama, sumber_url, tanggal_data, dipublikasikan,
          ST_AsGeoJSON(geometri) AS geometri_geojson
        FROM wilayah_rawan_area ORDER BY dibuat_pada DESC, id_area DESC
      `)
      res.json(rows)
    } catch (error) {
      next(error)
    }
  })

  adminRouter.post('/risiko', async (req, res, next) => {
    try {
      const district = requiredText(req.body, 'kecamatan', 'Kecamatan', 100)
      const neighborhood = requiredText(req.body, 'kelurahan', 'Kelurahan', 100)
      const level = req.body.tingkat_kerawanan
      if (!RISK_LEVELS.has(level)) badRequest('Tingkat kerawanan tidak valid.')
      const description = optionalText(req.body, 'deskripsi', 'Deskripsi', 5000)
      const sourceName = requiredText(req.body, 'sumber_nama', 'Nama sumber', 150)
      const sourceUrl = safeUrl(req.body.sumber_url, 'URL sumber')
      const date = dateValue(req.body.tanggal_data, 'Tanggal data', true)
      const published = req.body.dipublikasikan === true || req.body.dipublikasikan === 1 ? 1 : 0
      const wkt = parseGeometry(req.body.geometri)
      const [regions] = await pool.execute(
        'SELECT id_wilayah FROM wilayah WHERE kecamatan = ? AND kelurahan = ? LIMIT 1',
        [district, neighborhood],
      )
      if (!regions.length) badRequest('Kecamatan dan kelurahan harus sesuai dengan wilayah yang terdaftar.')
      const [result] = await pool.execute(`
        INSERT INTO wilayah_rawan_area
          (id_wilayah, kecamatan, kelurahan, tingkat_kerawanan, deskripsi, geometri,
           sumber_nama, sumber_url, tanggal_data, dipublikasikan)
        VALUES (?, ?, ?, ?, ?, ST_GeomFromText(?, 4326), ?, ?, ?, ?)
      `, [regions[0].id_wilayah, district, neighborhood, level, description, wkt, sourceName, sourceUrl, date, published])
      res.status(201).json({ id_area: result.insertId })
    } catch (error) {
      next(error)
    }
  })

  adminRouter.put('/risiko/:id', async (req, res, next) => {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'ID area rawan tidak valid.' })
    try {
      const district = requiredText(req.body, 'kecamatan', 'Kecamatan', 100)
      const neighborhood = requiredText(req.body, 'kelurahan', 'Kelurahan', 100)
      const level = req.body.tingkat_kerawanan
      if (!RISK_LEVELS.has(level)) badRequest('Tingkat kerawanan tidak valid.')
      const description = optionalText(req.body, 'deskripsi', 'Deskripsi', 5000)
      const sourceName = requiredText(req.body, 'sumber_nama', 'Nama sumber', 150)
      const sourceUrl = safeUrl(req.body.sumber_url, 'URL sumber')
      const date = dateValue(req.body.tanggal_data, 'Tanggal data', true)
      const published = req.body.dipublikasikan === true || req.body.dipublikasikan === 1 ? 1 : 0
      const wkt = parseGeometry(req.body.geometri)
      const [regions] = await pool.execute(
        'SELECT id_wilayah FROM wilayah WHERE kecamatan = ? AND kelurahan = ? LIMIT 1',
        [district, neighborhood],
      )
      if (!regions.length) badRequest('Kecamatan dan kelurahan harus sesuai dengan wilayah yang terdaftar.')
      const [result] = await pool.execute(`
        UPDATE wilayah_rawan_area
        SET id_wilayah = ?, kecamatan = ?, kelurahan = ?, tingkat_kerawanan = ?,
          deskripsi = ?, geometri = ST_GeomFromText(?, 4326), sumber_nama = ?,
          sumber_url = ?, tanggal_data = ?, dipublikasikan = ?, diperbarui_pada = CURRENT_TIMESTAMP
        WHERE id_area = ?
      `, [regions[0].id_wilayah, district, neighborhood, level, description, wkt, sourceName, sourceUrl, date, published, Number(req.params.id)])
      if (!result.affectedRows) {
        const [exists] = await pool.execute('SELECT id_area FROM wilayah_rawan_area WHERE id_area = ?', [Number(req.params.id)])
        if (!exists.length) return res.status(404).json({ error: 'Area rawan tidak ditemukan.' })
      }
      res.json({ ok: true })
    } catch (error) {
      next(error)
    }
  })

  adminRouter.delete('/risiko/:id', async (req, res, next) => {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'ID area rawan tidak valid.' })
    try {
      const [result] = await pool.execute('DELETE FROM wilayah_rawan_area WHERE id_area = ?', [Number(req.params.id)])
      if (!result.affectedRows) return res.status(404).json({ error: 'Area rawan tidak ditemukan.' })
      res.json({ ok: true })
    } catch (error) {
      next(error)
    }
  })

  adminRouter.get('/pengumuman', async (_req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT id_pengumuman, kategori, prioritas, judul, isi, status,
          mulai_publikasi, akhir_publikasi, dibuat_pada, diperbarui_pada
        FROM admin_announcements ORDER BY dibuat_pada DESC, id_pengumuman DESC
      `)
      res.json(rows)
    } catch (error) {
      next(error)
    }
  })

  function announcementFields(body) {
    const category = body.kategori
    if (!ANNOUNCEMENT_CATEGORIES.has(category)) badRequest('Kategori pengumuman tidak valid.')
    const priority = body.prioritas || 'sedang'
    if (!['rendah', 'sedang', 'tinggi'].includes(priority)) badRequest('Prioritas tidak valid.')
    const status = body.status || 'draf'
    if (!['draf', 'terbit', 'ditarik'].includes(status)) badRequest('Status publikasi tidak valid.')
    const start = dateTimeValue(body.mulai_publikasi, 'Waktu mulai publikasi', true)
    const end = dateTimeValue(body.akhir_publikasi, 'Waktu akhir publikasi', true)
    if (start && end && start >= end) badRequest('Waktu akhir harus setelah waktu mulai publikasi.')
    return {
      category,
      priority,
      title: requiredText(body, 'judul', 'Judul', 200),
      content: requiredText(body, 'isi', 'Isi pengumuman', 10000),
      status,
      start,
      end,
    }
  }

  adminRouter.post('/pengumuman', async (req, res, next) => {
    try {
      const fields = announcementFields(req.body)
      const [result] = await pool.execute(`
        INSERT INTO admin_announcements
          (kategori, prioritas, judul, isi, status, mulai_publikasi, akhir_publikasi, id_admin)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `, [fields.category, fields.priority, fields.title, fields.content, fields.status, fields.start, fields.end, req.admin.id_admin])
      res.status(201).json({ id_pengumuman: result.insertId })
    } catch (error) {
      next(error)
    }
  })

  adminRouter.put('/pengumuman/:id', async (req, res, next) => {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'ID pengumuman tidak valid.' })
    try {
      const fields = announcementFields(req.body)
      const [result] = await pool.execute(`
        UPDATE admin_announcements SET kategori = ?, prioritas = ?, judul = ?, isi = ?,
          status = ?, mulai_publikasi = ?, akhir_publikasi = ?, diperbarui_pada = CURRENT_TIMESTAMP
        WHERE id_pengumuman = ?
      `, [fields.category, fields.priority, fields.title, fields.content, fields.status, fields.start, fields.end, Number(req.params.id)])
      if (!result.affectedRows) {
        const [exists] = await pool.execute('SELECT id_pengumuman FROM admin_announcements WHERE id_pengumuman = ?', [Number(req.params.id)])
        if (!exists.length) return res.status(404).json({ error: 'Pengumuman tidak ditemukan.' })
      }
      res.json({ ok: true })
    } catch (error) {
      next(error)
    }
  })

  adminRouter.delete('/pengumuman/:id', async (req, res, next) => {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'ID pengumuman tidak valid.' })
    try {
      const [result] = await pool.execute('DELETE FROM admin_announcements WHERE id_pengumuman = ?', [Number(req.params.id)])
      if (!result.affectedRows) return res.status(404).json({ error: 'Pengumuman tidak ditemukan.' })
      res.json({ ok: true })
    } catch (error) {
      next(error)
    }
  })

  adminRouter.put('/fasilitas/:id', async (req, res, next) => {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'ID fasilitas tidak valid.' })
    try {
      const contact = optionalText(req.body, 'kontak', 'Kontak', 100)
      const description = optionalText(req.body, 'deskripsi', 'Deskripsi', 5000)
      const capacity = optionalPositiveNumber(req.body.kapasitas, 'Kapasitas', 1000000)
      const status = req.body.status_ketersediaan || 'belum_diketahui'
      if (!['tersedia', 'terbatas', 'tidak_tersedia', 'belum_diketahui'].includes(status)) badRequest('Status ketersediaan fasilitas tidak valid.')
      const [facilities] = await pool.execute('SELECT id_fasilitas FROM fasilitas_bencana WHERE id_fasilitas = ?', [Number(req.params.id)])
      if (!facilities.length) return res.status(404).json({ error: 'Fasilitas tidak ditemukan.' })
      await pool.execute(`
        INSERT INTO fasilitas_command_center
          (id_fasilitas, kontak, kapasitas, status_ketersediaan, deskripsi, diperbarui_pada)
        VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON DUPLICATE KEY UPDATE kontak = VALUES(kontak), kapasitas = VALUES(kapasitas),
          status_ketersediaan = VALUES(status_ketersediaan), deskripsi = VALUES(deskripsi),
          diperbarui_pada = CURRENT_TIMESTAMP
      `, [Number(req.params.id), contact, capacity, status, description])
      res.json({ ok: true })
    } catch (error) {
      next(error)
    }
  })

  adminRouter.get('/pengguna', async (req, res, next) => {
    try {
      const query = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : ''
      const filter = query ? 'WHERE u.nama LIKE ? OR u.email LIKE ?' : ''
      const values = query ? [`%${query}%`, `%${query}%`] : []
      const [rows] = await pool.execute(`
        SELECT u.id_pengguna, u.nama, u.email, u.status, u.dibuat_pada,
          COUNT(r.id_laporan) AS jumlah_laporan,
          MAX(r.dibuat_pada) AS laporan_terakhir
        FROM citizen_users u LEFT JOIN citizen_reports r ON r.id_pengguna = u.id_pengguna
        ${filter}
        GROUP BY u.id_pengguna, u.nama, u.email, u.status, u.dibuat_pada
        ORDER BY u.dibuat_pada DESC
      `, values)
      res.json(rows.map((row) => ({ ...row, jumlah_laporan: Number(row.jumlah_laporan) })))
    } catch (error) {
      next(error)
    }
  })

  adminRouter.get('/pengguna/:id', async (req, res, next) => {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'ID pengguna tidak valid.' })
    try {
      const [[users], [reports]] = await Promise.all([
        pool.execute('SELECT id_pengguna, nama, email, status, dibuat_pada FROM citizen_users WHERE id_pengguna = ?', [Number(req.params.id)]),
        pool.execute(`
          SELECT id_laporan, kode_laporan, judul, status, waktu_kejadian, dibuat_pada
          FROM citizen_reports WHERE id_pengguna = ? ORDER BY dibuat_pada DESC
        `, [Number(req.params.id)]),
      ])
      if (!users.length) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' })
      res.json({ ...users[0], laporan: reports })
    } catch (error) {
      next(error)
    }
  })

  adminRouter.patch('/pengguna/:id/status', async (req, res, next) => {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'ID pengguna tidak valid.' })
    const status = req.body.status
    if (!['aktif', 'nonaktif'].includes(status)) return res.status(400).json({ error: 'Status akun tidak valid.' })
    try {
      const [result] = await pool.execute(
        'UPDATE citizen_users SET status = ?, diperbarui_pada = CURRENT_TIMESTAMP WHERE id_pengguna = ?',
        [status, Number(req.params.id)],
      )
      if (!result.affectedRows) {
        const [users] = await pool.execute('SELECT id_pengguna FROM citizen_users WHERE id_pengguna = ?', [Number(req.params.id)])
        if (!users.length) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' })
      }
      res.json({ ok: true })
    } catch (error) {
      next(error)
    }
  })

  adminRouter.get('/notifikasi', async (_req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT id_notifikasi, kategori, judul, isi, id_laporan, dibaca_pada, dibuat_pada
        FROM admin_notifications ORDER BY dibaca_pada IS NULL DESC, dibuat_pada DESC LIMIT 100
      `)
      res.json(rows)
    } catch (error) {
      next(error)
    }
  })

  adminRouter.patch('/notifikasi/:id/dibaca', async (req, res, next) => {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'ID notifikasi tidak valid.' })
    try {
      const [result] = await pool.execute(
        'UPDATE admin_notifications SET dibaca_pada = COALESCE(dibaca_pada, CURRENT_TIMESTAMP) WHERE id_notifikasi = ?',
        [Number(req.params.id)],
      )
      if (!result.affectedRows) return res.status(404).json({ error: 'Notifikasi tidak ditemukan.' })
      res.json({ ok: true })
    } catch (error) {
      next(error)
    }
  })

  adminRouter.post('/notifikasi/baca-semua', async (_req, res, next) => {
    try {
      await pool.query('UPDATE admin_notifications SET dibaca_pada = CURRENT_TIMESTAMP WHERE dibaca_pada IS NULL')
      res.json({ ok: true })
    } catch (error) {
      next(error)
    }
  })

  adminRouter.get('/aktivitas', async (_req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT a.id_aktivitas, a.tindakan, a.entitas, a.id_entitas, a.ringkasan,
          a.dibuat_pada, u.username
        FROM admin_activity a LEFT JOIN admin_users u ON u.id_admin = a.id_admin
        ORDER BY a.dibuat_pada DESC LIMIT 200
      `)
      res.json(rows)
    } catch (error) {
      next(error)
    }
  })

  adminRouter.get('/analisis', async (req, res, next) => {
    try {
      const start = dateValue(req.query.mulai, 'Tanggal mulai', true)
      const end = dateValue(req.query.sampai, 'Tanggal akhir', true)
      if (start && end && start > end) badRequest('Tanggal mulai tidak boleh melewati tanggal akhir.')
      const district = typeof req.query.kecamatan === 'string' ? req.query.kecamatan.trim() : ''
      const eventConditions = []
      const eventValues = []
      addDateFilter(eventConditions, eventValues, 'k.tanggal_kejadian', start, end)
      if (district) {
        eventConditions.push('k.kecamatan = ?')
        eventValues.push(district)
      }
      const eventWhere = eventConditions.length ? `WHERE ${eventConditions.join(' AND ')}` : ''
      const reportConditions = []
      const reportValues = []
      addDateFilter(reportConditions, reportValues, 'r.waktu_kejadian', start, end)
      if (district) {
        reportConditions.push('r.kecamatan = ?')
        reportValues.push(district)
      }
      const reportWhere = reportConditions.length ? `WHERE ${reportConditions.join(' AND ')}` : ''
      const [[eventsByMonth], [eventsByDistrict], [reportsByStatus], [reportsByDistrict], [riskLevels]] = await Promise.all([
        pool.execute(`
          SELECT DATE_FORMAT(k.tanggal_kejadian, '%Y-%m') AS periode, COUNT(*) AS jumlah
          FROM kejadian_banjir k ${eventWhere}
          GROUP BY periode ORDER BY periode
        `, eventValues),
        pool.execute(`
          SELECT COALESCE(k.kecamatan, 'Belum diketahui') AS nama, COUNT(*) AS jumlah
          FROM kejadian_banjir k ${eventWhere}
          GROUP BY nama ORDER BY jumlah DESC, nama
        `, eventValues),
        pool.execute(`
          SELECT r.status, COUNT(*) AS jumlah FROM citizen_reports r ${reportWhere}
          GROUP BY r.status ORDER BY r.status
        `, reportValues),
        pool.execute(`
          SELECT COALESCE(r.kecamatan, 'Belum diketahui') AS nama, COUNT(*) AS jumlah
          FROM citizen_reports r ${reportWhere}
          GROUP BY nama ORDER BY jumlah DESC, nama
        `, reportValues),
        pool.query(`
          SELECT tingkat_kerawanan AS nama, COUNT(*) AS jumlah
          FROM wilayah_rawan_area WHERE dipublikasikan = 1
          GROUP BY tingkat_kerawanan ORDER BY FIELD(tingkat_kerawanan, 'tinggi', 'sedang', 'rendah')
        `),
      ])
      const numbers = (rows) => rows.map((row) => ({ ...row, jumlah: Number(row.jumlah) }))
      res.json({
        kejadian_per_bulan: numbers(eventsByMonth),
        kejadian_per_kecamatan: numbers(eventsByDistrict),
        laporan_per_status: numbers(reportsByStatus),
        laporan_per_kecamatan: numbers(reportsByDistrict),
        wilayah_per_kerawanan: numbers(riskLevels),
      })
    } catch (error) {
      next(error)
    }
  })

  adminRouter.get('/ekspor/:jenis/:format', async (req, res, next) => {
    try {
      const type = req.params.jenis
      const format = req.params.format
      if (!['csv', 'xlsx', 'pdf'].includes(format)) badRequest('Format ekspor harus csv, xlsx, atau pdf.')
      const start = dateValue(req.query.mulai, 'Tanggal mulai', true)
      const end = dateValue(req.query.sampai, 'Tanggal akhir', true)
      if (start && end && start > end) badRequest('Tanggal mulai tidak boleh melewati tanggal akhir.')
      const rows = await exportRows(pool, type, start, end)
      const filename = `floodmapping-${type}`

      if (format === 'csv') {
        const columns = rows.length ? Object.keys(rows[0]) : []
        const escape = (value) => {
          let text = String(exportColumnValue(value))
          if (/^[=+\-@]/.test(text) && !/^-?\d+(?:\.\d+)?$/.test(text)) text = `'${text}`
          return `"${text.replace(/"/g, '""')}"`
        }
        const csv = [columns.map(escape).join(';'), ...rows.map((row) => columns.map((column) => escape(row[column])).join(';'))].join('\r\n')
        res.set('Content-Disposition', `attachment; filename="${filename}.csv"`)
        return res.type('text/csv; charset=utf-8').send(`\uFEFF${csv}`)
      }

      if (format === 'xlsx') {
        const workbook = createXlsxBuffer(
          rows.map((row) => Object.fromEntries(
            Object.entries(row).map(([key, value]) => [key, exportColumnValue(value)]),
          )),
          type,
        )
        res.set('Content-Disposition', `attachment; filename="${filename}.xlsx"`)
        return res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(workbook)
      }

      res.set('Content-Disposition', `attachment; filename="${filename}.pdf"`)
      res.type('application/pdf')
      const document = new PDFDocument({ margin: 36, size: 'A4', layout: 'landscape' })
      document.pipe(res)
      document.fontSize(15).text(`Laporan FloodMapping: ${type}`, { continued: false })
      document.moveDown(0.5).fontSize(8).text(`Baris diekspor: ${rows.length}${rows.length === 10000 ? ' (batas maksimum)' : ''}`)
      document.moveDown()
      const columns = rows.length ? Object.keys(rows[0]) : []
      if (!rows.length) document.text('Tidak ada data untuk filter periode ini.')
      for (const row of rows) {
        document.fontSize(7).text(columns.map((column) => `${column}: ${exportColumnValue(row[column])}`).join(' | '), { width: 760 })
        document.moveDown(0.25)
      }
      document.end()
    } catch (error) {
      next(error)
    }
  })

  return { publicRouter, adminRouter }
}
