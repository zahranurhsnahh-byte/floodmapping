import cors from 'cors'
import express from 'express'
import { createAdminRouter } from './adminRoutes.js'
import { createCommandCenterRouters } from './commandCenterRoutes.js'

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const schemaColumnsCache = new WeakMap()
const REQUIRED_PUBLIC_TABLES = [
  'admin_announcements',
  'fasilitas_bencana',
  'fasilitas_command_center',
  'informasi_bencana',
  'kejadian_banjir',
  'kejadian_banjir_lokasi',
  'kejadian_banjir_sumber',
  'kejadian_command_center',
  'wilayah',
  'wilayah_geometri',
  'wilayah_rawan_area',
  'wilayah_rawan_banjir',
]

function validateDate(value, label) {
  if (!value) return null
  const parsed = new Date(`${value}T00:00:00Z`)
  if (!DATE_PATTERN.test(value) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    const error = new Error(`${label} harus menggunakan format YYYY-MM-DD.`)
    error.status = 400
    throw error
  }
  return value
}

function readDateRange(query) {
  const start = validateDate(query.mulai, 'Tanggal mulai')
  const end = validateDate(query.sampai, 'Tanggal akhir')
  if (start && end && start > end) {
    const error = new Error('Tanggal mulai tidak boleh melewati tanggal akhir.')
    error.status = 400
    throw error
  }
  return { start, end }
}

function addDateConditions(conditions, values, start, end, column = 'k.tanggal_kejadian') {
  if (start) {
    conditions.push(`${column} >= ?`)
    values.push(start)
  }
  if (end) {
    conditions.push(`${column} <= ?`)
    values.push(end)
  }
}

function toCount(value) {
  return Number(value || 0)
}

async function getSchemaColumns(pool, tableName) {
  let tables = schemaColumnsCache.get(pool)
  if (!tables) {
    tables = new Map()
    schemaColumnsCache.set(pool, tables)
  }
  if (!tables.has(tableName)) {
    const request = pool.query(
      'SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
      [tableName],
    ).then(([rows]) => new Set(rows.map((row) => String(row.COLUMN_NAME ?? row.column_name).toLowerCase())))
    const cachedRequest = request.catch((error) => {
      tables.delete(tableName)
      throw error
    })
    tables.set(tableName, cachedRequest)
  }
  return tables.get(tableName)
}

function optionalColumn(columns, alias, column) {
  return columns.has(column) ? `${alias}.${column}` : 'NULL'
}

function locationStatusSql(alias, hasPrecisionColumn) {
  const precision = hasPrecisionColumn
    ? `COALESCE(${alias}.ketepatan_lokasi, 'belum_terverifikasi')`
    : "'belum_terverifikasi'"
  return `CASE WHEN ${alias}.lokasi IS NULL THEN 'belum_berkoordinat'
    WHEN ST_SRID(${alias}.lokasi) <> 4326 OR ST_X(${alias}.lokasi) NOT BETWEEN -180 AND 180
      OR ST_Y(${alias}.lokasi) NOT BETWEEN -90 AND 90 THEN 'belum_terverifikasi'
    ELSE ${precision} END`
}

function queryInteger(value, label, min, max) {
  if (value === undefined || value === '') return null
  if (!/^\d+$/.test(String(value))) {
    const error = new Error(`${label} tidak valid.`)
    error.status = 400
    throw error
  }
  const parsed = Number(value)
  if (parsed < min || parsed > max) {
    const error = new Error(`${label} harus berada antara ${min} dan ${max}.`)
    error.status = 400
    throw error
  }
  return parsed
}

function getCoordinatesSql(alias, column) {
  const validPoint = `${alias}.${column} IS NOT NULL AND ST_SRID(${alias}.${column}) = 4326
    AND ST_X(${alias}.${column}) BETWEEN -180 AND 180
    AND ST_Y(${alias}.${column}) BETWEEN -90 AND 90`
  return `CASE WHEN ${validPoint} THEN ST_X(${alias}.${column}) ELSE NULL END AS longitude,
    CASE WHEN ${validPoint} THEN ST_Y(${alias}.${column}) ELSE NULL END AS latitude`
}

async function attachIncidentDetails(pool, rows, locationColumns) {
  if (!rows.length) return rows
  const ids = rows.map((row) => row.id_kejadian)
  const placeholders = ids.map(() => '?').join(', ')
  const precision = optionalColumn(locationColumns, 'l', 'ketepatan_lokasi')
  const status = locationStatusSql('l', locationColumns.has('ketepatan_lokasi'))
  const coordinateSource = optionalColumn(locationColumns, 'l', 'sumber_koordinat')
  const [[locations], [sources]] = await Promise.all([
    pool.execute(`
      SELECT
        l.id_lokasi, l.id_kejadian, l.id_sumber, l.id_wilayah,
        l.nama_lokasi, l.jenis_lokasi, l.rumah_terdampak, l.warga_terdampak,
        l.catatan, ${precision} AS ketepatan_lokasi,
        ${status} AS status_lokasi,
        ${coordinateSource} AS sumber_koordinat, COALESCE(w.kecamatan, l.kecamatan_sumber) AS kecamatan,
        COALESCE(w.kelurahan, l.nama_lokasi) AS kelurahan,
        ${getCoordinatesSql('l', 'lokasi')},
        ST_AsGeoJSON(wg.geometri) AS geometri_geojson,
        wg.id_wilayah AS id_wilayah_geometri,
        wg.sumber_nama AS geometri_sumber_nama,
        wg.sumber_url AS geometri_sumber_url
      FROM kejadian_banjir_lokasi l
      LEFT JOIN wilayah w ON w.id_wilayah = l.id_wilayah
      LEFT JOIN wilayah_geometri wg ON wg.id_wilayah = COALESCE(
        l.id_wilayah,
        CASE WHEN l.jenis_lokasi = 'kelurahan' THEN (
          SELECT w2.id_wilayah
          FROM wilayah w2
          WHERE LOWER(TRIM(w2.kelurahan)) = LOWER(TRIM(l.nama_lokasi))
            AND (l.kecamatan_sumber IS NULL
              OR LOWER(TRIM(w2.kecamatan)) = LOWER(TRIM(l.kecamatan_sumber)))
          LIMIT 1
        ) ELSE NULL END
      ) AND wg.aktif = 1
      WHERE l.id_kejadian IN (${placeholders})
      ORDER BY l.id_lokasi
    `, ids),
    pool.execute(`
      SELECT
        id_sumber, id_kejadian, sumber_nama, sumber_url, tanggal_publikasi,
        ringkasan, penyebab, jumlah_rumah_terdampak,
        jumlah_keluarga_terdampak, jumlah_warga_terdampak,
        status_verifikasi, catatan_verifikasi
      FROM kejadian_banjir_sumber
      WHERE id_kejadian IN (${placeholders})
      ORDER BY tanggal_publikasi DESC, id_sumber DESC
    `, ids),
  ])
  const locationsByEvent = new Map()
  const sourcesByEvent = new Map()
  for (const location of locations) {
    const grouped = locationsByEvent.get(location.id_kejadian) || []
    grouped.push(location)
    locationsByEvent.set(location.id_kejadian, grouped)
  }
  for (const source of sources) {
    const grouped = sourcesByEvent.get(source.id_kejadian) || []
    grouped.push(source)
    sourcesByEvent.set(source.id_kejadian, grouped)
  }
  return rows.map((row) => ({
    ...row,
    lokasi_terdampak: locationsByEvent.get(row.id_kejadian) || [],
    sumber_laporan: sourcesByEvent.get(row.id_kejadian) || [],
  }))
}

export function createApp(pool, options = {}) {
  const app = express()
  const frontendOrigin = options.frontendOrigin || process.env.FRONTEND_ORIGIN || 'http://localhost:5173'
  app.use(cors({ origin: frontendOrigin, credentials: true }))
  app.use(express.json({ limit: '15mb' }))
  const commandCenter = createCommandCenterRouters(pool, {
    auth: options.adminAuth,
    userAuth: options.userAuth,
    frontendOrigin,
  })
  app.use('/api', commandCenter.publicRouter)

  app.get('/api/health', async (req, res, next) => {
    try {
      const placeholders = REQUIRED_PUBLIC_TABLES.map(() => '?').join(', ')
      const [rows] = await pool.execute(`
        SELECT TABLE_NAME
        FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (${placeholders})
      `, REQUIRED_PUBLIC_TABLES)
      const available = new Set(rows.map((row) => row.TABLE_NAME ?? row.table_name))
      const missingTables = REQUIRED_PUBLIC_TABLES.filter((table) => !available.has(table))
      if (missingTables.length) {
        return res.status(503).json({
          status: 'error',
          database: 'floodmapping',
          missing_tables: missingTables,
        })
      }
      return res.json({ status: 'ok', database: 'floodmapping' })
    } catch (error) {
      next(error)
    }
  })

  app.get('/api/dashboard', async (req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT
          (SELECT COUNT(*) FROM kejadian_banjir k
            LEFT JOIN kejadian_command_center cc ON cc.id_kejadian = k.id_kejadian
            WHERE COALESCE(cc.dipublikasikan, 1) = 1) AS kejadian,
          (SELECT COUNT(DISTINCT kecamatan) FROM wilayah) AS kecamatan,
          (SELECT COUNT(*) FROM wilayah) AS kelurahan,
          (SELECT COUNT(*) FROM fasilitas_bencana) AS fasilitas,
          (SELECT COUNT(*) FROM wilayah_rawan_banjir) AS wilayah_rawan,
          (SELECT MAX(tanggal_pemeriksaan) FROM (
            SELECT diperiksa_pada AS tanggal_pemeriksaan FROM informasi_bencana
            UNION ALL SELECT diperiksa_pada FROM wilayah_rawan_banjir
            UNION ALL SELECT tanggal_verifikasi FROM kejadian_banjir
          ) AS pemeriksaan) AS sumber_diperiksa_pada,
          (SELECT MAX(diperbarui_pada) FROM (
            SELECT diperbarui_pada FROM kejadian_banjir
            UNION ALL SELECT diperbarui_pada FROM fasilitas_bencana
            UNION ALL SELECT diperbarui_pada FROM wilayah
            UNION ALL SELECT diperbarui_pada FROM informasi_bencana
            UNION ALL SELECT diperbarui_pada FROM wilayah_rawan_banjir
          ) AS perubahan) AS data_diperbarui_pada
      `)
      res.json(Object.fromEntries(
        Object.entries(rows[0]).map(([key, value]) => [
          key,
          ['sumber_diperiksa_pada', 'data_diperbarui_pada'].includes(key) ? value : toCount(value),
        ]),
      ))
    } catch (error) {
      next(error)
    }
  })

  app.get('/api/opsi', async (req, res, next) => {
    try {
      const [[districts], [neighborhoods], [types], [years], [months]] = await Promise.all([
        pool.query(`
          SELECT kecamatan FROM (
            SELECT kecamatan FROM wilayah
            UNION
            SELECT kecamatan FROM kejadian_banjir WHERE kecamatan IS NOT NULL
            UNION
            SELECT COALESCE(w.kecamatan, l.kecamatan_sumber) AS kecamatan
            FROM kejadian_banjir_lokasi l
            LEFT JOIN wilayah w ON w.id_wilayah = l.id_wilayah
            WHERE COALESCE(w.kecamatan, l.kecamatan_sumber) IS NOT NULL
          ) AS daftar_kecamatan
          ORDER BY kecamatan
        `),
        pool.query(`
          SELECT kecamatan, kelurahan FROM (
            SELECT kecamatan, kelurahan FROM wilayah
            UNION
            SELECT kecamatan, kelurahan FROM kejadian_banjir
            WHERE kelurahan IS NOT NULL
            UNION
            SELECT COALESCE(w.kecamatan, k.kecamatan, l.kecamatan_sumber) AS kecamatan,
              COALESCE(w.kelurahan, l.nama_lokasi) AS kelurahan
            FROM kejadian_banjir_lokasi l
            JOIN kejadian_banjir k ON k.id_kejadian = l.id_kejadian
            LEFT JOIN wilayah w ON w.id_wilayah = l.id_wilayah
            WHERE l.jenis_lokasi = 'kelurahan'
          ) AS daftar_kelurahan
          WHERE kelurahan IS NOT NULL
          ORDER BY kecamatan, kelurahan
        `),
        pool.query('SELECT DISTINCT jenis_kejadian FROM kejadian_banjir ORDER BY jenis_kejadian'),
        pool.query(`
          SELECT tahun FROM (
            SELECT DISTINCT YEAR(tanggal_kejadian) AS tahun FROM kejadian_banjir
            UNION SELECT 2026
            UNION SELECT 2025
          ) AS daftar_tahun
          ORDER BY tahun DESC
        `),
        pool.query('SELECT DISTINCT MONTH(tanggal_kejadian) AS bulan FROM kejadian_banjir ORDER BY bulan'),
      ])
      res.json({
        kecamatan: districts.map((row) => row.kecamatan),
        kelurahan: neighborhoods,
        jenis: types.map((row) => row.jenis_kejadian),
        tahun: years.map((row) => Number(row.tahun)),
        bulan: months.map((row) => Number(row.bulan)),
      })
    } catch (error) {
      next(error)
    }
  })

  app.get('/api/kejadian', async (req, res, next) => {
    try {
      const [eventColumns, locationColumns] = await Promise.all([
        getSchemaColumns(pool, 'kejadian_banjir'),
        getSchemaColumns(pool, 'kejadian_banjir_lokasi'),
      ])
      const { start, end } = readDateRange(req.query)
      const year = queryInteger(req.query.tahun, 'Tahun', 1900, 2100)
      const month = queryInteger(req.query.bulan, 'Bulan', 1, 12)
      const limit = queryInteger(req.query.limit, 'Batas data', 1, 100)
      const conditions = []
      const values = []

      if (req.query.kecamatan) {
        conditions.push(`(
          COALESCE(w.kecamatan, k.kecamatan) = ?
          OR EXISTS (
            SELECT 1 FROM kejadian_banjir_lokasi fl
            LEFT JOIN wilayah fw ON fw.id_wilayah = fl.id_wilayah
            WHERE fl.id_kejadian = k.id_kejadian
              AND COALESCE(fw.kecamatan, fl.kecamatan_sumber) = ?
          )
        )`)
        values.push(req.query.kecamatan, req.query.kecamatan)
      }
      if (req.query.kelurahan) {
        conditions.push(`(
          COALESCE(w.kelurahan, k.kelurahan) = ?
          OR EXISTS (
            SELECT 1 FROM kejadian_banjir_lokasi fl
            LEFT JOIN wilayah fw ON fw.id_wilayah = fl.id_wilayah
            WHERE fl.id_kejadian = k.id_kejadian
              AND COALESCE(fw.kelurahan, fl.nama_lokasi) = ?
          )
        )`)
        values.push(req.query.kelurahan, req.query.kelurahan)
      }
      if (req.query.jenis) {
        conditions.push('k.jenis_kejadian = ?')
        values.push(req.query.jenis)
      }

      addDateConditions(conditions, values, start, end)
      if (year) {
        conditions.push('YEAR(k.tanggal_kejadian) = ?')
        values.push(year)
      }
      if (month) {
        conditions.push('MONTH(k.tanggal_kejadian) = ?')
        values.push(month)
      }

      if (req.query.q) {
        const search = String(req.query.q).trim().slice(0, 100)
        if (search) {
          conditions.push(`(
            k.jenis_kejadian LIKE ? OR
            COALESCE(w.kecamatan, k.kecamatan) LIKE ? OR
            COALESCE(w.kelurahan, k.kelurahan) LIKE ? OR
            k.sumber_data LIKE ? OR
            EXISTS (
              SELECT 1 FROM kejadian_banjir_lokasi sl
              WHERE sl.id_kejadian = k.id_kejadian AND sl.nama_lokasi LIKE ?
            ) OR
            EXISTS (
              SELECT 1 FROM kejadian_banjir_sumber ss
              WHERE ss.id_kejadian = k.id_kejadian
                AND (ss.sumber_nama LIKE ? OR ss.ringkasan LIKE ?)
            )
          )`)
          values.push(...Array(7).fill(`%${search}%`))
        }
      }

      conditions.push('COALESCE(cc.dipublikasikan, 1) = 1')
      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
      const limitClause = limit ? 'LIMIT ?' : ''
      if (limit) values.push(limit)
      const description = optionalColumn(eventColumns, 'k', 'deskripsi')
      const precision = optionalColumn(eventColumns, 'k', 'ketepatan_lokasi')
      const status = locationStatusSql('k', eventColumns.has('ketepatan_lokasi'))
      const coordinateSource = optionalColumn(eventColumns, 'k', 'sumber_koordinat')
      const [rows] = await pool.execute(`
        SELECT
          k.id_kejadian, k.tanggal_kejadian, k.jenis_kejadian,
          COALESCE(w.kecamatan, k.kecamatan) AS kecamatan,
          COALESCE(w.kelurahan, k.kelurahan) AS kelurahan,
          k.sumber_data, ${description} AS deskripsi, k.id_wilayah,
          ${precision} AS ketepatan_lokasi,
          ${status} AS status_lokasi,
          ${coordinateSource} AS sumber_koordinat,
          k.status_verifikasi, k.tanggal_verifikasi, k.diperbarui_pada,
          k.tinggi_air_cm, k.dampak, k.status_kejadian,
          COALESCE(cc.dipublikasikan, 1) AS dipublikasikan,
          ${getCoordinatesSql('k', 'lokasi')},
          ST_AsGeoJSON(kg.geometri) AS geometri_geojson,
          kg.id_wilayah AS id_wilayah_geometri,
          kg.sumber_nama AS geometri_sumber_nama,
          kg.sumber_url AS geometri_sumber_url
        FROM kejadian_banjir k
        LEFT JOIN wilayah w ON w.id_wilayah = k.id_wilayah
        LEFT JOIN kejadian_command_center cc ON cc.id_kejadian = k.id_kejadian
        LEFT JOIN wilayah_geometri kg ON kg.id_wilayah = COALESCE(
          k.id_wilayah,
          (SELECT w2.id_wilayah
           FROM wilayah w2
           WHERE LOWER(TRIM(w2.kecamatan)) = LOWER(TRIM(k.kecamatan))
             AND LOWER(TRIM(w2.kelurahan)) = LOWER(TRIM(k.kelurahan))
           LIMIT 1)
        ) AND kg.aktif = 1
        ${where}
        ORDER BY k.tanggal_kejadian DESC, k.id_kejadian DESC
        ${limitClause}
      `, values)
      res.json(await attachIncidentDetails(pool, rows, locationColumns))
    } catch (error) {
      next(error)
    }
  })

  app.get('/api/wilayah', async (req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT
          w.id_wilayah, w.kecamatan, w.kelurahan,
          COUNT(DISTINCT COALESCE(k.id_kejadian, l.id_kejadian)) AS jumlah_kejadian,
          COUNT(DISTINCT r.id_rawan) AS status_rawan,
          w.sumber_data, w.diperbarui_pada,
          MAX(CASE WHEN w.pusat_wilayah IS NOT NULL AND ST_SRID(w.pusat_wilayah) = 4326
            THEN ST_X(w.pusat_wilayah) ELSE NULL END) AS longitude,
          MAX(CASE WHEN w.pusat_wilayah IS NOT NULL AND ST_SRID(w.pusat_wilayah) = 4326
            THEN ST_Y(w.pusat_wilayah) ELSE NULL END) AS latitude
        FROM wilayah w
        LEFT JOIN kejadian_banjir k ON k.id_wilayah = w.id_wilayah OR (
          k.id_wilayah IS NULL
          AND LOWER(TRIM(k.kecamatan)) = LOWER(TRIM(w.kecamatan))
          AND LOWER(TRIM(k.kelurahan)) = LOWER(TRIM(w.kelurahan))
        )
        LEFT JOIN kejadian_banjir_lokasi l ON l.id_wilayah = w.id_wilayah
        LEFT JOIN wilayah_rawan_banjir r ON r.id_wilayah = w.id_wilayah
        GROUP BY w.id_wilayah, w.kecamatan, w.kelurahan
        ORDER BY w.kecamatan, w.kelurahan
      `)
      res.json(rows.map((row) => ({
        ...row,
        jumlah_kejadian: toCount(row.jumlah_kejadian),
        status_rawan: toCount(row.status_rawan),
      })))
    } catch (error) {
      next(error)
    }
  })

  app.get('/api/wilayah-geometri', async (req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT
          w.id_wilayah, w.kecamatan, w.kelurahan,
          ST_AsGeoJSON(wg.geometri) AS geometri_geojson,
          wg.id_geometri,
          wg.sumber_nama AS geometri_sumber_nama,
          wg.sumber_url AS geometri_sumber_url,
          wg.tanggal_data AS geometri_tanggal_data
        FROM wilayah w
        LEFT JOIN wilayah_geometri wg
          ON wg.id_wilayah = w.id_wilayah AND wg.aktif = 1
        ORDER BY w.kecamatan, w.kelurahan
      `)
      res.json(rows)
    } catch (error) {
      next(error)
    }
  })

  app.get('/api/fasilitas', async (req, res, next) => {
    try {
      const facilityColumns = await getSchemaColumns(pool, 'fasilitas_bencana')
      const address = optionalColumn(facilityColumns, 'f', 'alamat')
      const precision = optionalColumn(facilityColumns, 'f', 'ketepatan_lokasi')
      const status = locationStatusSql('f', facilityColumns.has('ketepatan_lokasi'))
      const coordinateSource = optionalColumn(facilityColumns, 'f', 'sumber_koordinat')
      const [rows] = await pool.query(`
        SELECT
          f.id_fasilitas, f.nama_fasilitas, f.jenis_fasilitas, f.sumber_data,
          ${address} AS alamat, ${precision} AS ketepatan_lokasi,
          ${status} AS status_lokasi, ${coordinateSource} AS sumber_koordinat,
          f.diperbarui_pada, fc.kontak, fc.kapasitas, fc.status_ketersediaan,
          fc.deskripsi AS deskripsi_fasilitas,
          ${getCoordinatesSql('f', 'lokasi')}
        FROM fasilitas_bencana f
        LEFT JOIN fasilitas_command_center fc ON fc.id_fasilitas = f.id_fasilitas
        ORDER BY jenis_fasilitas, nama_fasilitas
      `)
      res.json(rows)
    } catch (error) {
      next(error)
    }
  })

  app.get('/api/wilayah-rawan', async (req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT
          r.id_rawan, r.id_wilayah,
          COALESCE(w.kecamatan, r.kecamatan_sumber) AS kecamatan,
          COALESCE(w.kelurahan, r.kelurahan_sumber) AS kelurahan,
          r.kecamatan_sumber, r.kelurahan_sumber, r.catatan_pemetaan,
          r.sumber_nama, r.sumber_url, r.tanggal_publikasi,
          r.status_verifikasi, r.diperiksa_pada, r.diperbarui_pada,
          CASE WHEN w.id_wilayah IS NULL THEN 0 ELSE 1 END AS cocok_dengan_wilayah,
          CASE WHEN wg.id_geometri IS NULL THEN 0 ELSE 1 END AS geometri_tersedia,
          ST_AsGeoJSON(wg.geometri) AS geometri_geojson,
          wg.sumber_nama AS geometri_sumber_nama,
          wg.sumber_url AS geometri_sumber_url,
          wg.tanggal_data AS geometri_tanggal_data
        FROM wilayah_rawan_banjir r
        LEFT JOIN wilayah w ON w.id_wilayah = COALESCE(
          r.id_wilayah,
          (SELECT w2.id_wilayah
           FROM wilayah w2
           WHERE LOWER(TRIM(w2.kecamatan)) = LOWER(TRIM(r.kecamatan_sumber))
             AND LOWER(TRIM(w2.kelurahan)) = LOWER(TRIM(r.kelurahan_sumber))
           LIMIT 1)
        )
        LEFT JOIN wilayah_geometri wg ON wg.id_wilayah = w.id_wilayah AND wg.aktif = 1
        ORDER BY r.kecamatan_sumber, r.kelurahan_sumber
      `)
      res.json(rows)
    } catch (error) {
      next(error)
    }
  })

  app.get('/api/informasi-bencana', async (req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT
          id_informasi, kategori, judul, ringkasan, tanggal_publikasi,
          sumber_nama, sumber_url, status_verifikasi, diperiksa_pada, diperbarui_pada
        FROM informasi_bencana
        ORDER BY tanggal_publikasi DESC, id_informasi DESC
      `)
      res.json(rows)
    } catch (error) {
      next(error)
    }
  })

  app.get('/api/analisis', async (req, res, next) => {
    try {
      const { start, end } = readDateRange(req.query)
      const conditions = []
      const values = []
      addDateConditions(conditions, values, start, end)
      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
      const regionWhere = conditions.length ? `AND ${conditions.join(' AND ')}` : ''
      const [byDistrict, byNeighborhood, byType, byMonth, byRiskDistrict, byRiskNeighborhood] = await Promise.all([
        pool.execute(`
          SELECT area.kecamatan AS nama, COUNT(DISTINCT area.id_kejadian) AS jumlah
          FROM (
            SELECT k.id_kejadian,
              COALESCE(w.kecamatan, k.kecamatan, 'Tidak diketahui') AS kecamatan
            FROM kejadian_banjir k
            LEFT JOIN wilayah w ON w.id_wilayah = k.id_wilayah
            WHERE ${conditions.length ? conditions.join(' AND ') : '1 = 1'}
              AND (k.id_wilayah IS NOT NULL OR k.kecamatan IS NOT NULL OR k.kelurahan IS NOT NULL
                OR NOT EXISTS (
                  SELECT 1 FROM kejadian_banjir_lokasi any_location
                  WHERE any_location.id_kejadian = k.id_kejadian
                ))
            UNION ALL
            SELECT k.id_kejadian,
              COALESCE(w.kecamatan, l.kecamatan_sumber, 'Tidak diketahui') AS kecamatan
            FROM kejadian_banjir_lokasi l
            JOIN kejadian_banjir k ON k.id_kejadian = l.id_kejadian
            LEFT JOIN wilayah w ON w.id_wilayah = l.id_wilayah
            WHERE 1 = 1 ${regionWhere}
          ) area
          GROUP BY area.kecamatan ORDER BY jumlah DESC, nama
        `, [...values, ...values]),
        pool.execute(`
          SELECT area.kecamatan, area.kelurahan,
            COUNT(DISTINCT area.id_kejadian) AS jumlah
          FROM (
            SELECT k.id_kejadian,
              COALESCE(w.kecamatan, k.kecamatan, 'Tidak diketahui') AS kecamatan,
              COALESCE(w.kelurahan, k.kelurahan, 'Tidak diketahui') AS kelurahan
            FROM kejadian_banjir k
            LEFT JOIN wilayah w ON w.id_wilayah = k.id_wilayah
            WHERE ${conditions.length ? conditions.join(' AND ') : '1 = 1'}
              AND (k.id_wilayah IS NOT NULL OR k.kecamatan IS NOT NULL OR k.kelurahan IS NOT NULL
                OR NOT EXISTS (
                  SELECT 1 FROM kejadian_banjir_lokasi any_location
                  WHERE any_location.id_kejadian = k.id_kejadian
                ))
            UNION ALL
            SELECT k.id_kejadian,
              COALESCE(w.kecamatan, l.kecamatan_sumber, 'Tidak diketahui') AS kecamatan,
              COALESCE(w.kelurahan, l.nama_lokasi) AS kelurahan
            FROM kejadian_banjir_lokasi l
            JOIN kejadian_banjir k ON k.id_kejadian = l.id_kejadian
            LEFT JOIN wilayah w ON w.id_wilayah = l.id_wilayah
            WHERE 1 = 1 ${regionWhere}
          ) area
          GROUP BY area.kecamatan, area.kelurahan
          ORDER BY jumlah DESC, kecamatan, kelurahan
        `, [...values, ...values]),
        pool.execute(`
          SELECT k.jenis_kejadian AS nama, COUNT(*) AS jumlah
          FROM kejadian_banjir k ${where}
          GROUP BY k.jenis_kejadian ORDER BY jumlah DESC, nama
        `, values),
        pool.execute(`
          SELECT DATE_FORMAT(k.tanggal_kejadian, '%Y-%m') AS periode,
            COUNT(*) AS jumlah
          FROM kejadian_banjir k ${where}
          GROUP BY periode ORDER BY periode
        `, values),
        pool.query(`
          SELECT COALESCE(w.kecamatan, r.kecamatan_sumber) AS nama,
            COUNT(*) AS jumlah
          FROM wilayah_rawan_banjir r
          LEFT JOIN wilayah w ON w.id_wilayah = r.id_wilayah
          GROUP BY nama ORDER BY jumlah DESC, nama
        `),
        pool.query(`
          SELECT COALESCE(w.kecamatan, r.kecamatan_sumber) AS kecamatan,
            COALESCE(w.kelurahan, r.kelurahan_sumber) AS kelurahan,
            COUNT(*) AS jumlah
          FROM wilayah_rawan_banjir r
          LEFT JOIN wilayah w ON w.id_wilayah = r.id_wilayah
          GROUP BY
            COALESCE(w.kecamatan, r.kecamatan_sumber),
            COALESCE(w.kelurahan, r.kelurahan_sumber)
          ORDER BY jumlah DESC, kecamatan, kelurahan
        `),
      ])
      const countRows = (result) => result[0].map((row) => ({
        ...row,
        jumlah: toCount(row.jumlah),
      }))
      res.json({
        kecamatan: countRows(byDistrict),
        kelurahan: countRows(byNeighborhood),
        jenis: countRows(byType),
        periode: countRows(byMonth),
        kecamatan_rawan: countRows(byRiskDistrict),
        kelurahan_rawan: countRows(byRiskNeighborhood),
      })
    } catch (error) {
      next(error)
    }
  })

  app.use('/api/admin', createAdminRouter(pool, {
    auth: options.adminAuth,
    frontendOrigin,
    commandRouter: commandCenter.adminRouter,
  }))

  app.get('/api/analisis/jarak', async (req, res, next) => {
    try {
      const [rows] = await pool.query(`
        WITH titik_kejadian AS (
          SELECT
            k.id_kejadian, NULL AS id_lokasi, k.tanggal_kejadian,
            k.jenis_kejadian,
            COALESCE(w.kelurahan, k.kelurahan, 'Lokasi kejadian') AS nama_lokasi,
            k.lokasi
          FROM kejadian_banjir k
          LEFT JOIN wilayah w ON w.id_wilayah = k.id_wilayah
          WHERE k.lokasi IS NOT NULL
          UNION ALL
          SELECT
            k.id_kejadian, l.id_lokasi, k.tanggal_kejadian,
            k.jenis_kejadian,
            COALESCE(w.kelurahan, l.nama_lokasi) AS nama_lokasi,
            l.lokasi
          FROM kejadian_banjir_lokasi l
          JOIN kejadian_banjir k ON k.id_kejadian = l.id_kejadian
          LEFT JOIN wilayah w ON w.id_wilayah = l.id_wilayah
          WHERE l.lokasi IS NOT NULL
        )
        SELECT
          p.id_kejadian, p.id_lokasi, p.tanggal_kejadian, p.jenis_kejadian,
          p.nama_lokasi, f.id_fasilitas, f.nama_fasilitas, f.jenis_fasilitas,
          ST_Distance_Sphere(p.lokasi, f.lokasi) AS jarak_meter
        FROM titik_kejadian p
        CROSS JOIN fasilitas_bencana f
        WHERE f.lokasi IS NOT NULL
          AND ST_SRID(p.lokasi) = 4326 AND ST_SRID(f.lokasi) = 4326
        ORDER BY p.id_kejadian, jarak_meter
      `)
      res.json(rows.map((row) => ({ ...row, jarak_meter: Number(row.jarak_meter) })))
    } catch (error) {
      next(error)
    }
  })

  app.use((req, res) => {
    res.status(404).json({ error: 'Endpoint tidak ditemukan.' })
  })

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error)
    if (error.status) {
      return res.status(error.status).json({ error: error.message })
    }
    console.error('Kesalahan API:', error)
    const message = process.env.NODE_ENV === 'production'
      ? 'Terjadi kesalahan saat mengakses data. Periksa koneksi database dan log backend.'
      : error.message
    return res.status(500).json({ error: message })
  })

  return app
}
