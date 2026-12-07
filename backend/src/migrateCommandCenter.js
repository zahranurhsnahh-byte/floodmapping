import 'dotenv/config'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createPool } from './db.js'

const additions = [
  ['kejadian_banjir', 'deskripsi', 'TEXT NULL'],
  ['kejadian_banjir', 'ketepatan_lokasi', "ENUM('titik_terverifikasi','perkiraan_kelurahan','belum_terverifikasi','belum_berkoordinat') NOT NULL DEFAULT 'belum_terverifikasi'"],
  ['kejadian_banjir', 'sumber_koordinat', 'VARCHAR(500) NULL'],
  ['kejadian_banjir', 'tinggi_air_cm', 'DECIMAL(7,2) NULL'],
  ['kejadian_banjir', 'dampak', 'TEXT NULL'],
  ['kejadian_banjir', 'status_kejadian', "ENUM('aktif','selesai','nonaktif') NOT NULL DEFAULT 'aktif'"],
  ['kejadian_banjir', 'dipublikasikan', 'TINYINT(1) NOT NULL DEFAULT 1'],
  ['kejadian_banjir_lokasi', 'ketepatan_lokasi', "ENUM('titik_terverifikasi','perkiraan_kelurahan','belum_terverifikasi','belum_berkoordinat') NOT NULL DEFAULT 'belum_terverifikasi'"],
  ['kejadian_banjir_lokasi', 'sumber_koordinat', 'VARCHAR(500) NULL'],
  ['fasilitas_bencana', 'alamat', 'VARCHAR(500) NULL'],
  ['fasilitas_bencana', 'ketepatan_lokasi', "ENUM('titik_terverifikasi','perkiraan_kelurahan','belum_terverifikasi','belum_berkoordinat') NOT NULL DEFAULT 'belum_terverifikasi'"],
  ['fasilitas_bencana', 'sumber_koordinat', 'VARCHAR(500) NULL'],
]

const pool = createPool()
let connection
try {
  const databaseName = process.env.DB_NAME || 'floodmapping'
  if (databaseName !== 'floodmapping') {
    throw new Error('Migrasi hanya diizinkan untuk database floodmapping. Periksa DB_NAME.')
  }

  connection = await pool.getConnection()
  const [[lock]] = await connection.query("SELECT GET_LOCK('floodmapping_command_center_migration', 30) AS acquired")
  if (Number(lock.acquired) !== 1) throw new Error('Tidak dapat mengunci migrasi; coba lagi.')

  let addedColumns = 0
  for (const [table, column, definition] of additions) {
    const [[existing]] = await connection.execute(`
      SELECT COUNT(*) AS count
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?
    `, [table, column])
    if (Number(existing.count) === 0) {
      await connection.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`)
      addedColumns += 1
      console.log(`Kolom baru ditambahkan: ${table}.${column}`)
    }
  }

  const migrationPath = fileURLToPath(new URL('../migrations/006_admin_command_center.sql', import.meta.url))
  const migration = await readFile(migrationPath, 'utf8')
  const statements = migration
    .split(';')
    .map((statement) => statement.replace(/^\s*--.*$/gm, '').trim())
    .filter(Boolean)
  let createdTables = 0
  for (const statement of statements) {
    await connection.query(statement)
    createdTables += 1
  }

  const [[internalNoteColumn]] = await connection.execute(`
    SELECT COUNT(*) AS count
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'citizen_reports' AND COLUMN_NAME = 'catatan_internal'
  `)
  if (Number(internalNoteColumn.count) === 0) {
    await connection.query('ALTER TABLE citizen_reports ADD COLUMN catatan_internal TEXT NULL')
    console.log('Kolom baru ditambahkan: citizen_reports.catatan_internal')
  }

  console.log(`Migrasi aditif selesai (${addedColumns} kolom diperiksa/ditambahkan; ${createdTables} definisi tabel dijalankan).`)
  console.log('Tidak ada tabel atau baris lama yang dihapus, dikosongkan, atau diganti.')
} catch (error) {
  console.error(`Migrasi Command Center gagal: ${error.message}`)
  process.exitCode = 1
} finally {
  if (connection) {
    await connection.query("SELECT RELEASE_LOCK('floodmapping_command_center_migration')").catch((error) => {
      console.error(`Gagal melepas kunci migrasi: ${error.message}`)
      process.exitCode = 1
    })
    connection.release()
  }
  await pool.end()
}
