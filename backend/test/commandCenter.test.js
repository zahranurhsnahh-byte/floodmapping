import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { hashAdminPassword, verifyAdminPassword } from '../src/adminAuth.js'
import { createApp } from '../src/app.js'
import { unzipSync, strFromU8 } from 'fflate'
import { createXlsxBuffer } from '../src/xlsxExport.js'

const executions = []
const storedUsers = new Map()
const storedReports = []
const adminPassword = 'FloodMapping-Test-Admin-2026!'
const citizenPassword = 'FloodMapping-Test-Citizen-2026!'
let adminUser
let server
let baseUrl

const pool = {
  async query(sql) {
    if (sql.includes('FROM admin_announcements')) return [[{ id_pengumuman: 5, judul: 'Pengumuman aktif' }]]
    return [[]]
  },
  async execute(sql, values = []) {
    executions.push({ sql, values })
    if (sql.includes('FROM kejadian_banjir k')) {
      return [[{ id_kejadian: 7, jenis_kejadian: 'Banjir & genangan' }]]
    }
    if (sql.includes('FROM admin_users')) {
      return [[adminUser.username === values[0] ? adminUser : null].filter(Boolean)]
    }
    if (sql.includes('FROM citizen_users WHERE email')) {
      const user = storedUsers.get(values[0])
      return [[user].filter(Boolean)]
    }
    if (sql.includes('INSERT INTO citizen_users')) {
      const user = {
        id_pengguna: 3,
        nama: values[0],
        email: values[1],
        password_hash: values[2],
        status: 'aktif',
      }
      storedUsers.set(user.email, user)
      return [{ insertId: user.id_pengguna, affectedRows: 1 }]
    }
    if (sql.includes('FROM citizen_reports WHERE id_pengguna')) return [storedReports]
    if (sql.includes('FROM citizen_report_history')) return [[{
      id_laporan: 10,
      status_sebelumnya: null,
      status_baru: 'menunggu_verifikasi',
      pesan_publik: 'Laporan diterima.',
      dibuat_pada: '2026-03-08 10:00:00',
    }]]
    if (sql.includes('INSERT INTO admin_announcements')) return [{ insertId: 77, affectedRows: 1 }]
    return [{ affectedRows: 1 }]
  },
  async getConnection() {
    return {
      async beginTransaction() {},
      async commit() {},
      async rollback() {},
      release() {},
      async execute(sql, values = []) {
        executions.push({ sql, values })
        if (sql.includes('INSERT INTO citizen_reports')) {
          storedReports.push({
            id_laporan: 10,
            kode_laporan: values[0],
            judul: values[2],
            deskripsi: values[3],
            waktu_kejadian: values[4],
            tinggi_air_cm: values[5],
            kecamatan: values[6],
            kelurahan: values[7],
            status: 'menunggu_verifikasi',
            longitude: 106.1,
            latitude: -2.1,
            kunci_foto: values[9],
          })
          return [{ insertId: 10, affectedRows: 1 }]
        }
        return [{ affectedRows: 1 }]
      },
    }
  },
}

before(async () => {
  const passwordHash = await hashAdminPassword(adminPassword)
  adminUser = { id_admin: 1, username: 'operator@example.test', password_hash: passwordHash }
  const secret = 'test-secret-with-at-least-thirty-two-bytes'
  server = createApp(pool, {
    adminAuth: { sessionSecret: secret, secureCookie: false },
    userAuth: { sessionSecret: secret, secureCookie: false },
  }).listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
})

test('ekspor XLSX menghasilkan workbook valid dan mengamankan teks sel', () => {
  const workbook = unzipSync(createXlsxBuffer([
    { judul: 'Banjir & genangan', catatan: '<informasi>' },
  ], 'kejadian'))
  const sheet = strFromU8(workbook['xl/worksheets/sheet1.xml'])
  assert.match(strFromU8(workbook['xl/workbook.xml']), /name="kejadian"/)
  assert.match(sheet, /Banjir &amp; genangan/)
  assert.match(sheet, /&lt;informasi&gt;/)
  assert.match(sheet, /<row r="2">/)
})

test('akun masyarakat menyimpan hash bcrypt dan dapat mengirim laporan dengan lokasi', async () => {
  const registration = await fetch(`${baseUrl}/api/akun/daftar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nama: 'Pelapor Uji', email: 'pelapor@example.test', password: citizenPassword }),
  })
  assert.equal(registration.status, 201)
  const user = await registration.json()
  assert.equal(user.email, 'pelapor@example.test')
  assert.equal(await verifyAdminPassword(citizenPassword, storedUsers.get(user.email).password_hash), true)
  assert.equal(JSON.stringify(user).includes('password'), false)
  const cookie = registration.headers.get('set-cookie').split(';', 1)[0]

  const reportBody = new FormData()
  reportBody.set('judul', 'Laporan banjir uji')
  reportBody.set('deskripsi', 'Laporan untuk pengujian endpoint dengan mock database.')
  reportBody.set('waktu_kejadian', '2026-03-08T10:00')
  reportBody.set('longitude', '106.1')
  reportBody.set('latitude', '-2.1')
  reportBody.set('tinggi_air_cm', '25')
  const submission = await fetch(`${baseUrl}/api/laporan`, {
    method: 'POST',
    headers: { Cookie: cookie },
    body: reportBody,
  })
  assert.equal(submission.status, 201)
  const result = await submission.json()
  assert.equal(result.status, 'menunggu_verifikasi')
  assert.ok(result.kode_laporan.startsWith('FM-'))
  assert.ok(executions.some(({ sql }) => sql.includes('INSERT INTO citizen_report_history')))
  assert.ok(executions.some(({ sql }) => sql.includes('INSERT INTO admin_notifications')))

  const myReports = await fetch(`${baseUrl}/api/laporan/saya`, { headers: { Cookie: cookie } })
  assert.equal(myReports.status, 200)
  const [report] = await myReports.json()
  assert.equal(report.id_laporan, 10)
  assert.equal(report.riwayat[0].status_baru, 'menunggu_verifikasi')
  assert.equal('catatan_internal' in report, false)
})

test('API admin Command Center terlindungi dan pengumuman dapat dikelola', async () => {
  const denied = await fetch(`${baseUrl}/api/admin/command/laporan`)
  assert.equal(denied.status, 401)

  const login = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: adminUser.username, password: adminPassword }),
  })
  assert.equal(login.status, 200)
  const cookie = login.headers.get('set-cookie').split(';', 1)[0]
  const headers = { Cookie: cookie, 'Content-Type': 'application/json' }

  const invalidRisk = await fetch(`${baseUrl}/api/admin/command/risiko`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      kecamatan: 'Rangkui',
      kelurahan: 'Bintang',
      tingkat_kerawanan: 'tinggi',
      sumber_nama: 'Kajian',
      sumber_url: 'https://example.test/risiko',
      geometri: { type: 'Point', coordinates: [106.1, -2.1] },
    }),
  })
  assert.equal(invalidRisk.status, 400)
  assert.match((await invalidRisk.json()).error, /Polygon/)

  const announcement = await fetch(`${baseUrl}/api/admin/command/pengumuman`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      kategori: 'umum',
      prioritas: 'sedang',
      judul: 'Informasi layanan',
      isi: 'Informasi yang disiapkan admin.',
      status: 'draf',
    }),
  })
  assert.equal(announcement.status, 201)
  assert.deepEqual(await announcement.json(), { id_pengumuman: 77 })
  assert.ok(executions.some(({ sql }) => sql.includes('INSERT INTO admin_activity')))

  const publicNotices = await fetch(`${baseUrl}/api/pengumuman`)
  assert.equal(publicNotices.status, 200)
  assert.equal((await publicNotices.json())[0].id_pengumuman, 5)
})

test('endpoint ekspor XLSX memerlukan sesi admin dan mengirim workbook berisi data', async () => {
  const login = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: adminUser.username, password: adminPassword }),
  })
  assert.equal(login.status, 200)
  const cookie = login.headers.get('set-cookie').split(';', 1)[0]
  const response = await fetch(`${baseUrl}/api/admin/command/ekspor/kejadian/xlsx`, {
    headers: { Cookie: cookie },
  })
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type'), /spreadsheetml\.sheet/)
  const archive = unzipSync(new Uint8Array(await response.arrayBuffer()))
  const sheet = strFromU8(archive['xl/worksheets/sheet1.xml'])
  assert.match(sheet, /Banjir &amp; genangan/)
})
