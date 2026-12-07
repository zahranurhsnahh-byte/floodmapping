import { createHmac, timingSafeEqual } from 'node:crypto'
import bcrypt from 'bcryptjs'

export const ADMIN_COOKIE_NAME = 'floodmapping_admin'
export const ADMIN_SESSION_SECONDS = 8 * 60 * 60
const BCRYPT_ROUNDS = 12

export async function hashAdminPassword(password) {
  if (typeof password !== 'string' || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('Password admin tidak boleh melebihi 72 byte UTF-8 untuk hashing bcrypt.')
  }
  return bcrypt.hash(password, BCRYPT_ROUNDS)
}

export function isAdminPasswordHash(value) {
  return typeof value === 'string' && /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(value)
}

export async function verifyAdminPassword(password, encodedHash) {
  if (!isAdminPasswordHash(encodedHash)) return false
  if (typeof password !== 'string' || Buffer.byteLength(password, 'utf8') > 72) return false
  return bcrypt.compare(password, encodedHash)
}

export function isAdminAuthConfigured(auth) {
  return Boolean(auth && typeof auth.sessionSecret === 'string'
    && Buffer.byteLength(auth.sessionSecret) >= 32)
}

export function createAdminSession(username, secret, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({
    sub: username,
    exp: Math.floor(now / 1000) + ADMIN_SESSION_SECONDS,
  })).toString('base64url')
  const signature = createHmac('sha256', secret).update(payload).digest('base64url')
  return `${payload}.${signature}`
}

export function getAdminSessionUsername(token, secret, now = Date.now()) {
  if (typeof token !== 'string') return null
  const [payload, signature, extra] = token.split('.')
  if (!payload || !signature || extra !== undefined) return null

  const expectedSignature = createHmac('sha256', secret).update(payload).digest()
  let actualSignature
  try {
    actualSignature = Buffer.from(signature, 'base64url')
  } catch {
    return null
  }
  if (actualSignature.length !== expectedSignature.length
    || !timingSafeEqual(actualSignature, expectedSignature)) return null

  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    if (typeof data.sub !== 'string' || !Number.isInteger(data.exp)
      || data.exp <= Math.floor(now / 1000)) return null
    return data.sub
  } catch {
    return null
  }
}

export function verifyAdminSession(token, username, secret, now = Date.now()) {
  return getAdminSessionUsername(token, secret, now) === username
}
