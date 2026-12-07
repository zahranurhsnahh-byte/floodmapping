import 'dotenv/config'
import { createPool } from './db.js'
import { hashAdminPassword } from './adminAuth.js'

async function prompt(label, hidden = false) {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    throw new Error('Jalankan perintah ini langsung di terminal interaktif agar password tidak terlihat.')
  }

  process.stdout.write(label)
  process.stdin.setRawMode(true)
  process.stdin.setEncoding('utf8')
  process.stdin.resume()

  return new Promise((resolve, reject) => {
    let value = ''
    const finish = (error) => {
      process.stdin.removeListener('data', onData)
      process.stdin.setRawMode(false)
      process.stdin.pause()
      process.stdout.write('\n')
      if (error) reject(error)
      else resolve(value)
    }
    const onData = (chunk) => {
      for (const character of chunk) {
        if (character === '\u0003' || character === '\u0004') {
          finish(new Error('Pembuatan akun admin dibatalkan.'))
          return
        }
        if (character === '\r' || character === '\n') {
          finish()
          return
        }
        if (character === '\u007f' || character === '\b') {
          if (value) {
            value = [...value].slice(0, -1).join('')
            process.stdout.write('\b \b')
          }
          continue
        }
        if (character >= ' ') {
          value += character
          process.stdout.write(hidden ? '*' : character)
        }
      }
    }
    process.stdin.on('data', onData)
  })
}

try {
  const databaseName = process.env.DB_NAME || 'floodmapping'
  if (databaseName !== 'floodmapping') {
    throw new Error('Pembuatan akun admin hanya diizinkan pada database floodmapping. Periksa DB_NAME di backend/.env.')
  }

  const username = (await prompt('Username atau email admin: ')).trim()
  if (!/^[a-zA-Z0-9._@+-]{3,100}$/.test(username)) {
    throw new Error('Username harus 3–100 karakter dan hanya boleh berisi huruf, angka, titik, garis, +, _, atau @.')
  }

  const password = await prompt('Password admin (12–72 byte UTF-8): ', true)
  if (password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('Password harus minimal 12 karakter dan maksimal 72 byte UTF-8.')
  }
  const confirmation = await prompt('Ulangi password admin: ', true)
  if (password !== confirmation) throw new Error('Konfirmasi password tidak cocok.')

  const pool = createPool()
  let connection
  try {
    connection = await pool.getConnection()
    const [[lock]] = await connection.query("SELECT GET_LOCK('floodmapping_admin_bootstrap', 10) AS acquired")
    if (Number(lock.acquired) !== 1) {
      throw new Error('Tidak dapat mengunci proses bootstrap admin; coba lagi.')
    }

    await connection.query(`
      CREATE TABLE IF NOT EXISTS admin_users (
        id_admin INT NOT NULL AUTO_INCREMENT,
        username VARCHAR(100) NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        diperbarui_pada DATETIME NULL,
        PRIMARY KEY (id_admin),
        UNIQUE KEY uq_admin_users_username (username)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
    `)

    const [[count]] = await connection.query('SELECT COUNT(*) AS total FROM admin_users')
    if (Number(count.total) > 0) {
      throw new Error('Akun admin sudah tersedia. Perintah ini hanya dapat membuat akun pertama.')
    }

    const passwordHash = await hashAdminPassword(password)
    await connection.execute(
      'INSERT INTO admin_users (username, password_hash) VALUES (?, ?)',
      [username, passwordHash],
    )
    console.log(`Akun administrator pertama untuk "${username}" berhasil dibuat.`)
  } finally {
    if (connection) {
      await connection.query("SELECT RELEASE_LOCK('floodmapping_admin_bootstrap')")
      connection.release()
    }
    await pool.end()
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
