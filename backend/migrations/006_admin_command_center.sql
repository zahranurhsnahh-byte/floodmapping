-- Additive Command Center storage. Existing portal tables and rows are not replaced.

CREATE TABLE IF NOT EXISTS citizen_users (
  id_pengguna INT NOT NULL AUTO_INCREMENT,
  nama VARCHAR(150) NOT NULL,
  email VARCHAR(191) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  status ENUM('aktif', 'nonaktif') NOT NULL DEFAULT 'aktif',
  dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  diperbarui_pada DATETIME NULL,
  PRIMARY KEY (id_pengguna),
  UNIQUE KEY uq_citizen_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS citizen_reports (
  id_laporan BIGINT NOT NULL AUTO_INCREMENT,
  kode_laporan VARCHAR(32) NOT NULL,
  id_pengguna INT NOT NULL,
  judul VARCHAR(200) NOT NULL,
  deskripsi TEXT NOT NULL,
  waktu_kejadian DATETIME NOT NULL,
  tinggi_air_cm DECIMAL(7,2) NULL,
  kecamatan VARCHAR(100) NULL,
  kelurahan VARCHAR(100) NULL,
  lokasi POINT NOT NULL,
  status ENUM('menunggu_verifikasi', 'terverifikasi', 'ditolak', 'ditindaklanjuti', 'selesai')
    NOT NULL DEFAULT 'menunggu_verifikasi',
  alasan_penolakan VARCHAR(1000) NULL,
  catatan_tindak_lanjut TEXT NULL,
  catatan_internal TEXT NULL,
  kunci_foto VARCHAR(255) NULL,
  dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  diperbarui_pada DATETIME NULL,
  PRIMARY KEY (id_laporan),
  UNIQUE KEY uq_citizen_reports_code (kode_laporan),
  UNIQUE KEY uq_citizen_reports_photo (kunci_foto),
  KEY idx_citizen_reports_status (status, dibuat_pada),
  KEY idx_citizen_reports_user (id_pengguna, dibuat_pada),
  CONSTRAINT fk_citizen_reports_user FOREIGN KEY (id_pengguna)
    REFERENCES citizen_users (id_pengguna) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS citizen_report_history (
  id_riwayat BIGINT NOT NULL AUTO_INCREMENT,
  id_laporan BIGINT NOT NULL,
  status_sebelumnya VARCHAR(40) NULL,
  status_baru VARCHAR(40) NOT NULL,
  jenis_pelaku ENUM('masyarakat', 'admin', 'sistem') NOT NULL,
  id_admin INT NULL,
  pesan_publik VARCHAR(1000) NULL,
  catatan_internal TEXT NULL,
  dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_riwayat),
  KEY idx_report_history_report (id_laporan, dibuat_pada),
  CONSTRAINT fk_report_history_report FOREIGN KEY (id_laporan)
    REFERENCES citizen_reports (id_laporan) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_report_history_admin FOREIGN KEY (id_admin)
    REFERENCES admin_users (id_admin) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS kejadian_command_center (
  id_kejadian INT NOT NULL,
  tinggi_air_cm DECIMAL(7,2) NULL,
  dampak TEXT NULL,
  status_kejadian ENUM('aktif', 'selesai', 'nonaktif') NOT NULL DEFAULT 'aktif',
  dipublikasikan TINYINT(1) NOT NULL DEFAULT 1,
  diperbarui_pada DATETIME NULL,
  PRIMARY KEY (id_kejadian),
  CONSTRAINT fk_command_event FOREIGN KEY (id_kejadian)
    REFERENCES kejadian_banjir (id_kejadian) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS fasilitas_command_center (
  id_fasilitas INT NOT NULL,
  kontak VARCHAR(100) NULL,
  kapasitas INT NULL,
  status_ketersediaan ENUM('tersedia', 'terbatas', 'tidak_tersedia', 'belum_diketahui')
    NOT NULL DEFAULT 'belum_diketahui',
  deskripsi TEXT NULL,
  diperbarui_pada DATETIME NULL,
  PRIMARY KEY (id_fasilitas),
  CONSTRAINT fk_command_facility FOREIGN KEY (id_fasilitas)
    REFERENCES fasilitas_bencana (id_fasilitas) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS wilayah_rawan_area (
  id_area BIGINT NOT NULL AUTO_INCREMENT,
  id_wilayah INT NULL,
  kecamatan VARCHAR(100) NOT NULL,
  kelurahan VARCHAR(100) NOT NULL,
  tingkat_kerawanan ENUM('rendah', 'sedang', 'tinggi') NOT NULL,
  deskripsi TEXT NULL,
  geometri MULTIPOLYGON NOT NULL,
  sumber_nama VARCHAR(150) NOT NULL,
  sumber_url VARCHAR(500) NOT NULL,
  tanggal_data DATE NULL,
  dipublikasikan TINYINT(1) NOT NULL DEFAULT 0,
  dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  diperbarui_pada DATETIME NULL,
  PRIMARY KEY (id_area),
  KEY idx_risk_area_region (id_wilayah),
  KEY idx_risk_area_published (dipublikasikan, tingkat_kerawanan),
  CONSTRAINT fk_command_risk_region FOREIGN KEY (id_wilayah)
    REFERENCES wilayah (id_wilayah) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS admin_announcements (
  id_pengumuman BIGINT NOT NULL AUTO_INCREMENT,
  kategori ENUM('informasi_banjir', 'peringatan_dini', 'imbauan', 'evakuasi', 'umum') NOT NULL,
  prioritas ENUM('rendah', 'sedang', 'tinggi') NOT NULL DEFAULT 'sedang',
  judul VARCHAR(200) NOT NULL,
  isi TEXT NOT NULL,
  status ENUM('draf', 'terbit', 'ditarik') NOT NULL DEFAULT 'draf',
  mulai_publikasi DATETIME NULL,
  akhir_publikasi DATETIME NULL,
  id_admin INT NULL,
  dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  diperbarui_pada DATETIME NULL,
  PRIMARY KEY (id_pengumuman),
  KEY idx_announcement_public (status, mulai_publikasi, akhir_publikasi),
  CONSTRAINT fk_announcement_admin FOREIGN KEY (id_admin)
    REFERENCES admin_users (id_admin) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS kejadian_laporan (
  id_kejadian INT NOT NULL,
  id_laporan BIGINT NOT NULL,
  id_admin INT NULL,
  dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_kejadian, id_laporan),
  UNIQUE KEY uq_report_linked_event (id_laporan),
  CONSTRAINT fk_event_report_event FOREIGN KEY (id_kejadian)
    REFERENCES kejadian_banjir (id_kejadian) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_event_report_report FOREIGN KEY (id_laporan)
    REFERENCES citizen_reports (id_laporan) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_event_report_admin FOREIGN KEY (id_admin)
    REFERENCES admin_users (id_admin) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS admin_notifications (
  id_notifikasi BIGINT NOT NULL AUTO_INCREMENT,
  kategori VARCHAR(40) NOT NULL,
  judul VARCHAR(200) NOT NULL,
  isi VARCHAR(1000) NOT NULL,
  id_laporan BIGINT NULL,
  id_admin INT NULL,
  dibaca_pada DATETIME NULL,
  dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_notifikasi),
  KEY idx_admin_notifications_unread (dibaca_pada, dibuat_pada),
  CONSTRAINT fk_notification_report FOREIGN KEY (id_laporan)
    REFERENCES citizen_reports (id_laporan) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_notification_admin FOREIGN KEY (id_admin)
    REFERENCES admin_users (id_admin) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS admin_activity (
  id_aktivitas BIGINT NOT NULL AUTO_INCREMENT,
  id_admin INT NULL,
  tindakan VARCHAR(60) NOT NULL,
  entitas VARCHAR(60) NOT NULL,
  id_entitas VARCHAR(80) NULL,
  ringkasan VARCHAR(500) NOT NULL,
  dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_aktivitas),
  KEY idx_admin_activity_date (dibuat_pada),
  CONSTRAINT fk_activity_admin FOREIGN KEY (id_admin)
    REFERENCES admin_users (id_admin) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
