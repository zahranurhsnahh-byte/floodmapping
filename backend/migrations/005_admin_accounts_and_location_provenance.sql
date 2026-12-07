-- Add administrator accounts and location provenance without replacing existing records.
-- Coordinate status defaults to unverified; existing coordinates are not promoted automatically.

CREATE TABLE IF NOT EXISTS admin_users (
  id_admin INT NOT NULL AUTO_INCREMENT,
  username VARCHAR(100) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  diperbarui_pada DATETIME NULL,
  PRIMARY KEY (id_admin),
  UNIQUE KEY uq_admin_users_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

ALTER TABLE kejadian_banjir
  ADD COLUMN IF NOT EXISTS deskripsi TEXT NULL,
  ADD COLUMN IF NOT EXISTS ketepatan_lokasi ENUM(
    'titik_terverifikasi', 'perkiraan_kelurahan', 'belum_terverifikasi', 'belum_berkoordinat'
  ) NOT NULL DEFAULT 'belum_terverifikasi',
  ADD COLUMN IF NOT EXISTS sumber_koordinat VARCHAR(500) NULL;

ALTER TABLE kejadian_banjir_lokasi
  ADD COLUMN IF NOT EXISTS ketepatan_lokasi ENUM(
    'titik_terverifikasi', 'perkiraan_kelurahan', 'belum_terverifikasi', 'belum_berkoordinat'
  ) NOT NULL DEFAULT 'belum_terverifikasi',
  ADD COLUMN IF NOT EXISTS sumber_koordinat VARCHAR(500) NULL;

ALTER TABLE fasilitas_bencana
  ADD COLUMN IF NOT EXISTS alamat VARCHAR(500) NULL,
  ADD COLUMN IF NOT EXISTS ketepatan_lokasi ENUM(
    'titik_terverifikasi', 'perkiraan_kelurahan', 'belum_terverifikasi', 'belum_berkoordinat'
  ) NOT NULL DEFAULT 'belum_terverifikasi',
  ADD COLUMN IF NOT EXISTS sumber_koordinat VARCHAR(500) NULL;
