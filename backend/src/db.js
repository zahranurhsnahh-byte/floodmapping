
import mysql from 'mysql2/promise'

export function createPool(config = process.env) {
  return mysql.createPool({
    host: config.DB_HOST || '127.0.0.1',
    port: Number(config.DB_PORT || 3306),
    user: config.DB_USER || 'root',
    password: config.DB_PASSWORD || '',
    database: config.DB_NAME || 'floodmapping',
    ssl: config.DB_SSL === 'true' ? { minVersion: 'TLSv1.2' } : undefined,
    waitForConnections: true,
    connectionLimit: 10,
    dateStrings: ['DATE'],
  })
}
