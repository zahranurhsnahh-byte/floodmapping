import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { hashAdminPassword } from '../src/adminAuth.js'
import { createApp } from '../src/app.js'

let server
let baseUrl
let adminAuth
let adminUser
const executed = []
const queried = []
const pool = {
  async query(sql, values = []) {
    queried.push(sql)
    if (sql.includes('information_schema.TABLES')) {
      return [values.map((TABLE_NAME) => ({ TABLE_NAME }))]
    }
    if (sql.includes('information_schema.COLUMNS')) {
      const columns = {
        kejadian_banjir: ['deskripsi', 'ketepatan_lokasi', 'sumber_koordinat'],
        kejadian_banjir_lokasi: ['ketepatan_lokasi', 'sumber_koordinat'],
        fasilitas_bencana: ['alamat', 'ketepatan_lokasi', 'sumber_koordinat'],
      }
      return [(columns[values[0]] || []).map((COLUMN_NAME) => ({ COLUMN_NAME }))]
    }
    if (sql === 'SELECT 1') return [[{ 1: 1 }]]
    if (sql.includes('GROUP BY YEAR(tanggal_kejadian)')) {
      return [[{ tahun: 2025, jumlah: 2 }]]
    }
    if (sql.includes('COUNT(DISTINCT k.id_kejadian)')) {
      return [[{ kecamatan: 'Rangkui', jumlah: 2 }]]
    }
    if (sql.includes('AS koordinat_valid')) {
      return [[{
        kejadian: 4, kecamatan: 7, kelurahan: 42, fasilitas: 4,
        wilayah_berbatas: 0, wilayah_tanpa_poligon: 42,
        koordinat_valid: 3, belum_berkoordinat: 56,
      }]]
    }
    if (sql.includes('SELECT id_kejadian, tanggal_kejadian')) {
      return [[{
        id_kejadian: 1,
        tanggal_kejadian: '2025-12-01',
        jenis_kejadian: '=HYPERLINK("https://example.test")',
        kecamatan: 'Rangkui',
        kelurahan: 'Bintang',
        longitude: null,
        latitude: null,
      }]]
    }
    if (sql.includes('ST_AsGeoJSON(wg.geometri)') && sql.includes('FROM wilayah w')) return [[
      {
        id_wilayah: 5, kecamatan: 'Rangkui', kelurahan: 'Bintang',
        geometri_geojson: '{"type":"MultiPolygon","coordinates":[]}',
        geometri_sumber_nama: 'Fixture sumber',
        geometri_sumber_url: 'https://contoh.invalid/batas.geojson',
      },
    ]]
    if (sql.includes('AS daftar_kecamatan')) return [[
      { kecamatan: 'Rangkui' },
      { kecamatan: 'Taman Sari' },
    ]]
    if (sql.includes('AS daftar_kelurahan')) return [[
      { kecamatan: 'Rangkui', kelurahan: 'Bintang' },
      { kecamatan: 'Taman Sari', kelurahan: 'Kampung Opas' },
    ]]
    if (sql.includes('SELECT tahun FROM (')) return [[
      { tahun: 2026 }, { tahun: 2025 }, { tahun: 2024 },
    ]]
    if (sql.includes('SELECT DISTINCT jenis_kejadian')) return [[{ jenis_kejadian: 'Banjir' }]]
    if (sql.includes('SELECT DISTINCT MONTH')) return [[{ bulan: 12 }]]
    if (sql.includes('FROM wilayah_rawan_banjir r') && sql.includes('AS kelurahan')) return [[
      { kecamatan: 'Gerunggang', kelurahan: 'Tua Tunu Indah', jumlah: 1 },
      { kecamatan: 'Gabek', kelurahan: 'Air Selemba', jumlah: 1 },
    ]]
    if (sql.includes('FROM wilayah_rawan_banjir r')) return [[
      { nama: 'Gerunggang', jumlah: 4 },
    ]]
    if (sql.includes('FROM fasilitas_bencana f')) return [[
      { id_fasilitas: 1, nama_fasilitas: 'Rumah sakit', longitude: 106.1, latitude: -2.1 },
    ]]
    if (sql.includes('ST_Distance_Sphere')) return [[]]
    return [[{
      kejadian: 4, kecamatan: 7, kelurahan: 42, fasilitas: 4, wilayah_rawan: 25,
      sumber_diperiksa_pada: '2026-12-03', data_diperbarui_pada: '2026-12-03 20:00:00',
    }]]
  },
  async execute(sql, values = []) {
    executed.push({ sql, values })
    if (sql.includes('information_schema.TABLES')) {
      return [values.map((TABLE_NAME) => ({ TABLE_NAME }))]
    }
    if (sql.includes('FROM admin_users')) {
      return [[String(values[0]).toLowerCase() === adminUser.username.toLowerCase() ? adminUser : null].filter(Boolean)]
    }
    if (sql.startsWith('DELETE FROM fasilitas_bencana')) return [{ affectedRows: 1 }]
    if (sql.includes('SELECT id_wilayah FROM wilayah')) return [[{ id_wilayah: 5 }]]
    if (sql.includes('INSERT INTO kejadian_banjir')) return [{ insertId: 99, affectedRows: 1 }]
    if (sql.includes('INSERT INTO fasilitas_bencana')) return [{ insertId: 44, affectedRows: 1 }]
    if (sql.includes('UPDATE kejadian_banjir') || sql.includes('UPDATE fasilitas_bencana')) {
      return [{ affectedRows: 1 }]
    }
    if (sql.includes('FROM kejadian_banjir_lokasi l') && sql.includes('IN (')) return [[
      {
        id_lokasi: 7, id_kejadian: 1, id_sumber: 8, nama_lokasi: 'Bintang',
        jenis_lokasi: 'kelurahan', kecamatan: 'Rangkui', kelurahan: 'Bintang',
        longitude: null, latitude: null,
      },
    ]]
    if (sql.includes('FROM kejadian_banjir_sumber') && sql.includes('IN (')) return [[
      {
        id_sumber: 8, id_kejadian: 1, sumber_nama: 'ANTARA',
        sumber_url: 'https://contoh.invalid/laporan',
        tanggal_publikasi: '2025-12-09', status_verifikasi: 'terverifikasi',
      },
    ]]
    if (sql.includes('FROM kejadian_banjir k')) return [[
      { id_kejadian: 1, longitude: null, latitude: null },
    ]]
    return [[
      { kecamatan: 'Rangkui', kelurahan: 'Bintang' },
    ]]
  },
  async getConnection() {
    return {
      async beginTransaction() {},
      async commit() {},
      async rollback() {},
      release() {},
      async execute(sql, values = []) {
        executed.push({ sql, values })
        if (sql.includes('SELECT id_kejadian FROM kejadian_banjir')) {
          return [[{ id_kejadian: values[0] }]]
        }
        if (sql.includes('SELECT id_wilayah, kecamatan, kelurahan')) {
          if (values[0] === 'Tidak Ada') return [[]]
          return [[{ id_wilayah: 5, kecamatan: 'Rangkui', kelurahan: 'Bintang' }]]
        }
        if (sql.includes('SELECT ST_SRID')) return [[{ srid: 4326, geom_type: 'MULTIPOLYGON' }]]
        return [{ affectedRows: 1 }]
      },
    }
  },
}

before(async () => {
  const passwordHash = await hashAdminPassword('FloodMapping-Test-Password-2026!')
  adminAuth = {
    username: 'admin@example.test',
    sessionSecret: 'test-session-secret-at-least-thirty-two-bytes',
    secureCookie: false,
  }
  adminUser = {
    id_admin: 1,
    username: adminAuth.username,
    password_hash: passwordHash,
  }
  server = createApp(pool, { adminAuth }).listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
})

test('dashboard merangkum angka dari database sebagai bilangan', async () => {
  const response = await fetch(`${baseUrl}/api/dashboard`)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    kejadian: 4, kecamatan: 7, kelurahan: 42, fasilitas: 4, wilayah_rawan: 25,
    sumber_diperiksa_pada: '2026-12-03', data_diperbarui_pada: '2026-12-03 20:00:00',
  })

  test('health memeriksa tabel inti dan mendeteksi database yang salah', async () => {
    const healthy = await fetch(`${baseUrl}/api/health`)
    assert.equal(healthy.status, 200)
    assert.deepEqual(await healthy.json(), { status: 'ok', database: 'floodmapping' })

    const missingTableServer = createApp({
      async execute() { return [[]] },
    }).listen(0)
    await new Promise((resolve) => missingTableServer.once('listening', resolve))
    try {
      const response = await fetch(`http://127.0.0.1:${missingTableServer.address().port}/api/health`)
      const result = await response.json()
      assert.equal(response.status, 503)
      assert.equal(result.status, 'error')
      assert.ok(result.missing_tables.includes('wilayah'))
    } finally {
      await new Promise((resolve, reject) => missingTableServer.close((error) => error ? reject(error) : resolve()))
    }
  })
})

test('filter kejadian menggunakan parameter SQL dan tanggal', async () => {
  const response = await fetch(`${baseUrl}/api/kejadian?kecamatan=Rangkui&mulai=2024-11-01&sampai=2024-12-31`)
  assert.equal(response.status, 200)
  const [event] = await response.json()
  assert.equal(event.id_kejadian, 1)
  assert.deepEqual(event.lokasi_terdampak.map((location) => location.nama_lokasi), ['Bintang'])
  assert.equal(event.sumber_laporan[0].sumber_nama, 'ANTARA')
  assert.deepEqual(executed.at(-3).values, ['Rangkui', 'Rangkui', '2024-11-01', '2024-12-31'])
  assert.match(executed.at(-3).sql, /EXISTS\s*\(\s*SELECT 1 FROM kejadian_banjir_lokasi fl/)
})

test('pencarian lokasi terdampak dan batas hasil memakai parameter SQL', async () => {
  const response = await fetch(`${baseUrl}/api/kejadian?q=Bintang&limit=1`)
  assert.equal(response.status, 200)
  assert.match(executed.at(-3).sql, /sl\.nama_lokasi LIKE \?/)
  assert.match(executed.at(-3).sql, /LIMIT \?/)
  assert.deepEqual(executed.at(-3).values, Array(7).fill('%Bintang%').concat(1))
})

test('filter tahun tetap menawarkan 2025 dan 2026 serta kelurahan dari sumber', async () => {
  const response = await fetch(`${baseUrl}/api/opsi`)
  assert.equal(response.status, 200)
  const result = await response.json()
  assert.deepEqual(result.tahun, [2026, 2025, 2024])
  assert.ok(result.kecamatan.includes('Taman Sari'))
  assert.ok(result.kelurahan.some((item) => item.kelurahan === 'Kampung Opas'))
})

test('filter riwayat menerima tahun dan bulan', async () => {
  const response = await fetch(`${baseUrl}/api/kejadian?tahun=2024&bulan=12`)
  assert.equal(response.status, 200)
  assert.deepEqual(executed.at(-3).values, [2024, 12])
  assert.match(executed.at(-3).sql, /YEAR\(k\.tanggal_kejadian\) = \?/)
  assert.match(executed.at(-3).sql, /MONTH\(k\.tanggal_kejadian\) = \?/)
})

test('endpoint kejadian dan fasilitas kompatibel dengan skema lama tanpa kolom metadata', async () => {
  const legacyColumns = {
    kejadian_banjir: [
      'id_kejadian', 'tanggal_kejadian', 'jenis_kejadian', 'kecamatan', 'kelurahan',
      'sumber_data', 'lokasi', 'id_wilayah', 'status_verifikasi', 'tanggal_verifikasi', 'diperbarui_pada',
    ],
    kejadian_banjir_lokasi: [
      'id_lokasi', 'id_kejadian', 'id_sumber', 'id_wilayah', 'kecamatan_sumber',
      'nama_lokasi', 'jenis_lokasi', 'rumah_terdampak', 'warga_terdampak', 'lokasi', 'catatan', 'dibuat_pada',
    ],
    fasilitas_bencana: [
      'id_fasilitas', 'nama_fasilitas', 'jenis_fasilitas', 'sumber_data', 'lokasi', 'diperbarui_pada',
    ],
  }
  const legacyPool = Object.create(pool)
  legacyPool.query = async (sql, values = []) => {
    if (sql.includes('information_schema.COLUMNS')) {
      return [(legacyColumns[values[0]] || []).map((COLUMN_NAME) => ({ COLUMN_NAME }))]
    }
    return pool.query(sql, values)
  }
  const legacyServer = createApp(legacyPool).listen(0)
  await new Promise((resolve) => legacyServer.once('listening', resolve))
  const legacyUrl = `http://127.0.0.1:${legacyServer.address().port}/api`
  try {
    const incidents = await fetch(`${legacyUrl}/kejadian?limit=1`)
    assert.equal(incidents.status, 200)
    assert.equal((await incidents.json()).length, 1)
    const incidentSql = executed.findLast((item) => item.sql.includes('FROM kejadian_banjir k')).sql
    assert.match(incidentSql, /NULL AS deskripsi/)
    assert.doesNotMatch(incidentSql, /k\.ketepatan_lokasi|k\.sumber_koordinat/)
    const locationSql = executed.findLast((item) => item.sql.includes('FROM kejadian_banjir_lokasi l') && item.sql.includes('IN (')).sql
    assert.doesNotMatch(locationSql, /l\.ketepatan_lokasi|l\.sumber_koordinat/)

    const facilities = await fetch(`${legacyUrl}/fasilitas`)
    assert.equal(facilities.status, 200)
    assert.equal((await facilities.json()).length, 1)
    const facilitySql = queried.findLast((sql) => sql.includes('FROM fasilitas_bencana f'))
    assert.match(facilitySql, /NULL AS alamat/)
    assert.doesNotMatch(facilitySql, /f\.ketepatan_lokasi|f\.sumber_koordinat/)
  } finally {
    await new Promise((resolve, reject) => legacyServer.close((error) => error ? reject(error) : resolve()))
  }
})

test('endpoint publik mengirim batas wilayah beserta provenance geometri', async () => {
  const response = await fetch(`${baseUrl}/api/wilayah-geometri`)
  assert.equal(response.status, 200)
  const [region] = await response.json()
  assert.equal(region.kelurahan, 'Bintang')
  assert.equal(region.geometri_sumber_nama, 'Fixture sumber')
  assert.match(queried.at(-1), /wg\.aktif = 1/)
})

test('tanggal yang salah ditolak dengan status 400', async () => {
  const response = await fetch(`${baseUrl}/api/kejadian?mulai=2024-02-31`)
  assert.equal(response.status, 400)
  assert.match((await response.json()).error, /YYYY-MM-DD/)
})

test('rentang tanggal terbalik ditolak dengan status 400', async () => {
  const response = await fetch(`${baseUrl}/api/analisis?mulai=2024-12-01&sampai=2024-11-30`)
  assert.equal(response.status, 400)
  assert.match((await response.json()).error, /tidak boleh melewati/)
})

test('analisis wilayah rawan mengelompokkan berdasarkan nama wilayah hasil pencocokan', async () => {
  const response = await fetch(`${baseUrl}/api/analisis`)
  assert.equal(response.status, 200)
  const result = await response.json()
  assert.deepEqual(result.kelurahan_rawan, [
    { kecamatan: 'Gerunggang', kelurahan: 'Tua Tunu Indah', jumlah: 1 },
    { kecamatan: 'Gabek', kelurahan: 'Air Selemba', jumlah: 1 },
  ])
  assert.match(queried.at(-1), /GROUP BY\s+COALESCE\(w\.kecamatan, r\.kecamatan_sumber\),\s+COALESCE\(w\.kelurahan, r\.kelurahan_sumber\)/)
})

test('analisis kejadian menghitung ID unik meskipun satu peristiwa memiliki banyak lokasi', async () => {
  const firstQueryIndex = executed.length
  const response = await fetch(`${baseUrl}/api/analisis?mulai=2025-01-01&sampai=2025-12-31`)
  assert.equal(response.status, 200)
  const result = await response.json()
  assert.ok(Array.isArray(result.kecamatan))
  const locationQueries = executed.slice(firstQueryIndex).filter((item) => item.sql.includes('COUNT(DISTINCT area.id_kejadian)'))
  assert.equal(locationQueries.length, 2)
  assert.ok(locationQueries.every((item) => item.sql.includes('UNION ALL')))
  assert.deepEqual(locationQueries[0].values, ['2025-01-01', '2025-12-31', '2025-01-01', '2025-12-31'])
})

test('endpoint analisis jarak hanya mengembalikan pasangan berkoordinat', async () => {
  const response = await fetch(`${baseUrl}/api/analisis/jarak`)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), [])
  assert.match(queried.at(-1), /ST_Distance_Sphere\(p\.lokasi, f\.lokasi\)/)
  assert.match(queried.at(-1), /FROM kejadian_banjir_lokasi l/)
})

test('impor GeoJSON membutuhkan sesi administrator', async () => {
  const response = await fetch(`${baseUrl}/api/admin/wilayah-geometri/impor`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  })
  assert.equal(response.status, 401)
})

test('dashboard admin menghitung koordinat dan polygon serta menyusun statistik', async () => {
  const login = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: adminAuth.username, password: 'FloodMapping-Test-Password-2026!' }),
  })
  const cookie = login.headers.get('set-cookie').split(';', 1)[0]
  const response = await fetch(`${baseUrl}/api/admin/dashboard`, { headers: { Cookie: cookie } })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    kejadian: 4,
    kecamatan: 7,
    kelurahan: 42,
    fasilitas: 4,
    wilayah_berbatas: 0,
    wilayah_tanpa_poligon: 42,
    koordinat_valid: 3,
    belum_berkoordinat: 56,
    per_tahun: [{ tahun: 2025, jumlah: 2 }],
    per_kecamatan: [{ kecamatan: 'Rangkui', jumlah: 2 }],
  })
})

test('laporan CSV terlindungi, aman dari formula, dan menyaring koordinat invalid', async () => {
  const denied = await fetch(`${baseUrl}/api/admin/laporan/kejadian.csv`)
  assert.equal(denied.status, 401)
  const login = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: adminAuth.username, password: 'FloodMapping-Test-Password-2026!' }),
  })
  const cookie = login.headers.get('set-cookie').split(';', 1)[0]
  const response = await fetch(`${baseUrl}/api/admin/laporan/kejadian.csv`, { headers: { Cookie: cookie } })
  assert.equal(response.status, 200)
  const report = await response.text()
  assert.match(report, /'=HYPERLINK\(""https:\/\/example\.test""\)/)
  assert.match(queried.at(-1), /ST_SRID\(lokasi\) = 4326/)
  assert.match(queried.at(-1), /THEN ST_X\(lokasi\) ELSE NULL END AS longitude/)
})

test('admin dapat memperbarui dan menghapus kejadian serta mengelola fasilitas', async () => {
  const denied = await fetch(`${baseUrl}/api/admin/kejadian/1`, { method: 'DELETE' })
  assert.equal(denied.status, 401)
  const login = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: adminAuth.username, password: 'FloodMapping-Test-Password-2026!' }),
  })
  const cookie = login.headers.get('set-cookie').split(';', 1)[0]
  const headers = { Cookie: cookie, 'Content-Type': 'application/json' }
  const event = {
    tanggal_kejadian: '2025-12-01',
    jenis_kejadian: 'Banjir',
    kecamatan: 'Rangkui',
    kelurahan: 'Bintang',
    sumber_data: 'https://contoh.invalid/laporan',
  }
  const eventUpdate = await fetch(`${baseUrl}/api/admin/kejadian/1`, {
    method: 'PUT', headers, body: JSON.stringify(event),
  })
  assert.equal(eventUpdate.status, 200)
  const eventDelete = await fetch(`${baseUrl}/api/admin/kejadian/1`, { method: 'DELETE', headers })
  assert.equal(eventDelete.status, 200)
  assert.ok(executed.some((item) => item.sql === 'DELETE FROM kejadian_banjir_lokasi WHERE id_kejadian = ?'))
  assert.ok(executed.some((item) => item.sql === 'DELETE FROM kejadian_banjir_sumber WHERE id_kejadian = ?'))
  assert.ok(executed.some((item) => item.sql === 'DELETE FROM kejadian_banjir WHERE id_kejadian = ?'))

  const facility = {
    nama_fasilitas: 'Posko uji',
    jenis_fasilitas: 'BPBD',
    sumber_data: 'https://contoh.invalid/posko',
    alamat: 'Alamat belum diverifikasi',
    ketepatan_lokasi: 'belum_berkoordinat',
  }
  const facilityCreate = await fetch(`${baseUrl}/api/admin/fasilitas`, {
    method: 'POST', headers, body: JSON.stringify(facility),
  })
  assert.equal(facilityCreate.status, 201)
  assert.deepEqual(await facilityCreate.json(), { id_fasilitas: 44 })
  const facilityUpdate = await fetch(`${baseUrl}/api/admin/fasilitas/4`, {
    method: 'PUT', headers, body: JSON.stringify(facility),
  })
  assert.equal(facilityUpdate.status, 200)
  const facilityDelete = await fetch(`${baseUrl}/api/admin/fasilitas/4`, { method: 'DELETE', headers })
  assert.equal(facilityDelete.status, 200)
})

test('admin dapat mengimpor polygon bersumber dan fitur tak cocok dilaporkan', async () => {
  const login = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: adminAuth.username, password: 'FloodMapping-Test-Password-2026!' }),
  })
  assert.equal(login.status, 200)
  const cookie = login.headers.get('set-cookie').split(';')[0]
  const ring = [
    [106.1, -2.1], [106.2, -2.1], [106.2, -2.2],
    [106.1, -2.2], [106.1, -2.1],
  ]
  const response = await fetch(`${baseUrl}/api/admin/wilayah-geometri/impor`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({
      sumber_nama: 'Fixture uji',
      sumber_url: 'https://example.test/geojson',
      properti_kecamatan: 'district',
      properti_kelurahan: 'ward',
      geojson: {
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', properties: { district: 'Rangkui', ward: 'Bintang' }, geometry: { type: 'Polygon', coordinates: [ring] } },
          { type: 'Feature', properties: { district: 'Tidak Ada', ward: 'Wilayah' }, geometry: { type: 'Polygon', coordinates: [ring] } },
        ],
      },
    }),
  })
  assert.equal(response.status, 201)
  const result = await response.json()
  assert.equal(result.tersimpan, 1)
  assert.equal(result.tidak_cocok, 1)
  assert.equal(result.versi_lama_dipertahankan, true)
  assert.ok(executed.some((item) => item.sql.includes('INSERT INTO wilayah_geometri')
    && item.values[1] === 'MULTIPOLYGON(((106.1 -2.1,106.2 -2.1,106.2 -2.2,106.1 -2.2,106.1 -2.1)))'))
})

test('impor menolak polygon dengan ring yang tidak tertutup', async () => {
  const login = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: adminAuth.username, password: 'FloodMapping-Test-Password-2026!' }),
  })
  const cookie = login.headers.get('set-cookie').split(';')[0]
  const response = await fetch(`${baseUrl}/api/admin/wilayah-geometri/impor`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({
      sumber_nama: 'Fixture uji',
      sumber_url: 'https://example.test/geojson',
      properti_kecamatan: 'district',
      properti_kelurahan: 'ward',
      geojson: {
        type: 'FeatureCollection',
        features: [{
          type: 'Feature',
          properties: { district: 'Rangkui', ward: 'Bintang' },
          geometry: { type: 'Polygon', coordinates: [[[106.1, -2.1], [106.2, -2.1], [106.2, -2.2], [106.1, -2.2]]] },
        }],
      },
    }),
  })
  assert.equal(response.status, 400)
  assert.match((await response.json()).error, /ring tertutup/)
})

test('admin tidak aktif tanpa kredensial awal dan endpoint publik tetap terbuka', async () => {
  const unconfiguredServer = createApp(pool).listen(0)
  await new Promise((resolve) => unconfiguredServer.once('listening', resolve))
  const unconfiguredUrl = `http://127.0.0.1:${unconfiguredServer.address().port}`
  try {
    const login = await fetch(`${unconfiguredUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'no-default-password' }),
    })
    assert.equal(login.status, 503)
    assert.match((await login.json()).error, /npm run create-admin/)

    const publicData = await fetch(`${unconfiguredUrl}/api/dashboard`)
    assert.equal(publicData.status, 200)
  } finally {
    await new Promise((resolve, reject) => unconfiguredServer.close((error) => error ? reject(error) : resolve()))
  }
})

test('login membatasi percobaan password yang gagal', async () => {
  const rateLimitedServer = createApp(pool, { adminAuth }).listen(0)
  await new Promise((resolve) => rateLimitedServer.once('listening', resolve))
  const rateLimitedUrl = `http://127.0.0.1:${rateLimitedServer.address().port}`
  try {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await fetch(`${rateLimitedUrl}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: adminAuth.username, password: 'wrong-password' }),
      })
      assert.equal(response.status, 401)
    }

    const limited = await fetch(`${rateLimitedUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: adminAuth.username, password: 'wrong-password' }),
    })
    assert.equal(limited.status, 429)
    assert.ok(Number(limited.headers.get('retry-after')) > 0)
  } finally {
    await new Promise((resolve, reject) => rateLimitedServer.close((error) => error ? reject(error) : resolve()))
  }
})

test('login admin, sesi terlindungi, logout, dan API publik', async () => {
  const denied = await fetch(`${baseUrl}/api/admin/session`)
  assert.equal(denied.status, 401)

  const protectedWrite = await fetch(`${baseUrl}/api/admin/kejadian`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  })
  assert.equal(protectedWrite.status, 401)

  const publicResponse = await fetch(`${baseUrl}/api/dashboard`)
  assert.equal(publicResponse.status, 200)

  const emptyCredentials = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: '', password: '' }),
  })
  assert.equal(emptyCredentials.status, 400)

  const foreignOrigin = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: {
      Origin: 'https://contoh.invalid',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ username: 'admin@example.test', password: 'anything' }),
  })
  assert.equal(foreignOrigin.status, 403)

  const failedLogin = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin@example.test', password: 'wrong-password' }),
  })
  assert.equal(failedLogin.status, 401)

  const login = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'ADMIN@example.test', password: 'FloodMapping-Test-Password-2026!' }),
  })
  assert.equal(login.status, 200)
  assert.deepEqual(await login.json(), { ok: true, username: 'admin@example.test' })
  const cookie = login.headers.get('set-cookie').split(';', 1)[0]
  assert.match(login.headers.get('set-cookie'), /HttpOnly/)
  assert.match(login.headers.get('set-cookie'), /SameSite=Strict/)
  assert.match(login.headers.get('set-cookie'), /Path=\/api\/admin/)
  assert.match(login.headers.get('set-cookie'), /Max-Age=28800/)

  const session = await fetch(`${baseUrl}/api/admin/session`, { headers: { Cookie: cookie } })
  assert.equal(session.status, 200)
  assert.deepEqual(await session.json(), { ok: true, username: 'admin@example.test' })

  const response = await fetch(`${baseUrl}/api/admin/kejadian`, {
    method: 'POST',
    headers: {
      Cookie: cookie,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      tanggal_kejadian: '2026-12-01',
      jenis_kejadian: 'Banjir',
      kecamatan: 'Rangkui',
      kelurahan: 'Bintang',
      sumber_data: 'https://contoh.invalid/laporan',
      sumber_koordinat: 'https://contoh.invalid/koordinat',
      longitude: 106.12545,
      latitude: -2.1436,
    }),
  })
  assert.equal(response.status, 201)
  assert.deepEqual(await response.json(), { id_kejadian: 99 })
  assert.match(executed.at(-1).sql, /ST_GeomFromText\(\?, 4326\)/)
  assert.ok(executed.at(-1).values.includes('POINT(106.12545 -2.1436)'))

  const logout = await fetch(`${baseUrl}/api/admin/logout`, {
    method: 'POST',
    headers: { Cookie: cookie },
  })
  assert.equal(logout.status, 200)
  const afterLogout = await fetch(`${baseUrl}/api/admin/session`, { headers: { Cookie: cookie } })
  assert.equal(afterLogout.status, 401)
})

test('koordinat admin di luar rentang ditolak sebelum menyentuh database', async () => {
  const login = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: adminAuth.username, password: 'FloodMapping-Test-Password-2026!' }),
  })
  const cookie = login.headers.get('set-cookie').split(';', 1)[0]
  const beforeCount = executed.length
  const response = await fetch(`${baseUrl}/api/admin/kejadian`, {
    method: 'POST',
    headers: {
      Cookie: cookie,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      tanggal_kejadian: '2026-12-01',
      jenis_kejadian: 'Banjir',
      kecamatan: 'Rangkui',
      kelurahan: 'Bintang',
      sumber_data: 'https://contoh.invalid/laporan',
      sumber_koordinat: 'https://contoh.invalid/koordinat',
      longitude: 181,
      latitude: -2,
    }),
  })
  assert.equal(response.status, 400)
  assert.ok(executed.slice(beforeCount).every((item) => item.sql.includes('FROM admin_users')))
})
