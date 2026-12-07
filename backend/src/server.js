import { randomBytes } from 'node:crypto'
import 'dotenv/config'
import { createApp } from './app.js'
import { isAdminAuthConfigured } from './adminAuth.js'
import { createPool } from './db.js'

const port = Number(process.env.PORT || 3001)
const pool = createPool()
const adminAuth = {
  sessionSecret: process.env.ADMIN_SESSION_SECRET
    || (process.env.NODE_ENV === 'production' ? '' : randomBytes(32).toString('base64url')),
  secureCookie: process.env.NODE_ENV === 'production' || process.env.ADMIN_COOKIE_SECURE === 'true',
}
const userAuth = {
  sessionSecret: process.env.USER_SESSION_SECRET
    || (process.env.NODE_ENV === 'production' ? '' : adminAuth.sessionSecret),
  secureCookie: adminAuth.secureCookie,
}
const app = createApp(pool, { adminAuth, userAuth })

if (!isAdminAuthConfigured(adminAuth)) {
  console.warn('Login admin belum aktif. Atur ADMIN_SESSION_SECRET di backend/.env untuk production.')
}
if (!isAdminAuthConfigured(userAuth)) {
  console.warn('Login/registrasi masyarakat belum aktif. Atur USER_SESSION_SECRET minimal 32 byte di backend/.env untuk production.')
}

try {
  await pool.query('SELECT 1')
  app.listen(port, () => {
    console.log(`API FloodMapping berjalan di http://localhost:${port}`)
  })
} catch (error) {
  console.error('Tidak dapat terhubung ke database floodmapping:', error.message)
  process.exitCode = 1
  await pool.end()
}
