-- Additive migration for the information portal. It does not drop or replace existing rows.

ALTER TABLE kejadian_banjir
  ADD COLUMN IF NOT EXISTS status_verifikasi ENUM('terverifikasi', 'belum_terverifikasi')
    NOT NULL DEFAULT 'belum_terverifikasi',
  ADD COLUMN IF NOT EXISTS tanggal_verifikasi DATE NULL,
  ADD COLUMN IF NOT EXISTS diperbarui_pada DATETIME NULL;

ALTER TABLE fasilitas_bencana
  ADD COLUMN IF NOT EXISTS diperbarui_pada DATETIME NULL;

ALTER TABLE wilayah
  ADD COLUMN IF NOT EXISTS sumber_data TEXT NULL,
  ADD COLUMN IF NOT EXISTS diperbarui_pada DATETIME NULL;

CREATE TABLE IF NOT EXISTS informasi_bencana (
  id_informasi INT NOT NULL AUTO_INCREMENT,
  kategori ENUM('potensi', 'kesiapsiagaan') NOT NULL,
  judul VARCHAR(255) NOT NULL,
  ringkasan TEXT NOT NULL,
  tanggal_publikasi DATE NOT NULL,
  sumber_nama VARCHAR(150) NOT NULL,
  sumber_url VARCHAR(500) NOT NULL,
  status_verifikasi ENUM('terverifikasi', 'diberitakan', 'belum_terverifikasi')
    NOT NULL DEFAULT 'belum_terverifikasi',
  diperiksa_pada DATE NULL,
  dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  diperbarui_pada DATETIME NULL,
  PRIMARY KEY (id_informasi),
  UNIQUE KEY uq_informasi_sumber (sumber_url(191))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS wilayah_rawan_banjir (
  id_rawan INT NOT NULL AUTO_INCREMENT,
  id_wilayah INT NULL,
  kecamatan_sumber VARCHAR(100) NOT NULL,
  kelurahan_sumber VARCHAR(100) NOT NULL,
  catatan_pemetaan VARCHAR(500) NULL,
  sumber_nama VARCHAR(150) NOT NULL,
  sumber_url VARCHAR(500) NOT NULL,
  tanggal_publikasi DATE NOT NULL,
  status_verifikasi ENUM('terverifikasi', 'diberitakan', 'belum_terverifikasi')
    NOT NULL DEFAULT 'belum_terverifikasi',
  diperiksa_pada DATE NULL,
  dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  diperbarui_pada DATETIME NULL,
  PRIMARY KEY (id_rawan),
  UNIQUE KEY uq_rawan_sumber_kelurahan (sumber_url(191), kecamatan_sumber, kelurahan_sumber),
  KEY idx_rawan_wilayah (id_wilayah),
  CONSTRAINT fk_rawan_wilayah FOREIGN KEY (id_wilayah)
    REFERENCES wilayah (id_wilayah) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- Existing official BPBD records were checked against their linked detail pages.
UPDATE kejadian_banjir
SET status_verifikasi = 'terverifikasi',
    tanggal_verifikasi = '2026-12-03',
    diperbarui_pada = CURRENT_TIMESTAMP
WHERE (
     sumber_data LIKE '%/detil/567'
  OR sumber_data LIKE '%/detil/569'
  OR sumber_data LIKE '%/detil/603'
  OR sumber_data LIKE '%/detil/605'
)
  AND (status_verifikasi <> 'terverifikasi' OR tanggal_verifikasi IS NULL);

-- Add official BPBD flood reports missing from the original sample, preserving existing records.
INSERT INTO kejadian_banjir
  (tanggal_kejadian, jenis_kejadian, kecamatan, kelurahan, sumber_data, lokasi,
   id_wilayah, status_verifikasi, tanggal_verifikasi, diperbarui_pada)
SELECT '2024-12-18', 'Banjir rob', 'Pangkalbalam', 'Rejosari',
       'BPBD Pangkalpinang - https://bpbd.pangkalpinangkota.go.id/index.php/info-bencana/detil/607',
       NULL, w.id_wilayah, 'terverifikasi', '2026-12-03', CURRENT_TIMESTAMP
FROM wilayah w
WHERE w.kecamatan = 'Pangkalbalam' AND w.kelurahan = 'Rejosari'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir k
    WHERE k.sumber_data LIKE '%/detil/607'
  );

INSERT INTO kejadian_banjir
  (tanggal_kejadian, jenis_kejadian, kecamatan, kelurahan, sumber_data, lokasi,
   id_wilayah, status_verifikasi, tanggal_verifikasi, diperbarui_pada)
SELECT '2024-12-18', 'Banjir rob', 'Bukit Intan', 'Pasir Putih',
       'BPBD Pangkalpinang - https://bpbd.pangkalpinangkota.go.id/index.php/info-bencana/detil/606',
       NULL, w.id_wilayah, 'terverifikasi', '2026-12-03', CURRENT_TIMESTAMP
FROM wilayah w
WHERE w.kecamatan = 'Bukit Intan' AND w.kelurahan = 'Pasir Putih'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir k
    WHERE k.sumber_data LIKE '%/detil/606'
  );

INSERT INTO kejadian_banjir
  (tanggal_kejadian, jenis_kejadian, kecamatan, kelurahan, sumber_data, lokasi,
   id_wilayah, status_verifikasi, tanggal_verifikasi, diperbarui_pada)
SELECT '2024-12-18', 'Banjir rob', 'Tamansari', 'Gedung Nasional',
       'BPBD Pangkalpinang - https://bpbd.pangkalpinangkota.go.id/index.php/info-bencana/detil/604',
       NULL, w.id_wilayah, 'terverifikasi', '2026-12-03', CURRENT_TIMESTAMP
FROM wilayah w
WHERE w.kecamatan = 'Tamansari' AND w.kelurahan = 'Gedung Nasional'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir k
    WHERE k.sumber_data LIKE '%/detil/604'
  );

INSERT INTO kejadian_banjir
  (tanggal_kejadian, jenis_kejadian, kecamatan, kelurahan, sumber_data, lokasi,
   id_wilayah, status_verifikasi, tanggal_verifikasi, diperbarui_pada)
SELECT '2024-12-17', 'Banjir rob', 'Bukit Intan', 'Pasir Putih',
       'BPBD Pangkalpinang - https://bpbd.pangkalpinangkota.go.id/index.php/info-bencana/detil/602',
       NULL, w.id_wilayah, 'terverifikasi', '2026-12-03', CURRENT_TIMESTAMP
FROM wilayah w
WHERE w.kecamatan = 'Bukit Intan' AND w.kelurahan = 'Pasir Putih'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir k
    WHERE k.sumber_data LIKE '%/detil/602'
  );

INSERT INTO kejadian_banjir
  (tanggal_kejadian, jenis_kejadian, kecamatan, kelurahan, sumber_data, lokasi,
   id_wilayah, status_verifikasi, tanggal_verifikasi, diperbarui_pada)
SELECT '2024-12-17', 'Banjir rob', 'Tamansari', 'Opas Indah',
       'BPBD Pangkalpinang - https://bpbd.pangkalpinangkota.go.id/index.php/info-bencana/detil/601',
       NULL, w.id_wilayah, 'terverifikasi', '2026-12-03', CURRENT_TIMESTAMP
FROM wilayah w
WHERE w.kecamatan = 'Tamansari' AND w.kelurahan = 'Opas Indah'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir k
    WHERE k.sumber_data LIKE '%/detil/601'
  );

INSERT INTO kejadian_banjir
  (tanggal_kejadian, jenis_kejadian, kecamatan, kelurahan, sumber_data, lokasi,
   id_wilayah, status_verifikasi, tanggal_verifikasi, diperbarui_pada)
SELECT '2024-12-17', 'Banjir rob', 'Tamansari', 'Gedung Nasional',
       'BPBD Pangkalpinang - https://bpbd.pangkalpinangkota.go.id/index.php/info-bencana/detil/600',
       NULL, w.id_wilayah, 'terverifikasi', '2026-12-03', CURRENT_TIMESTAMP
FROM wilayah w
WHERE w.kecamatan = 'Tamansari' AND w.kelurahan = 'Gedung Nasional'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir k
    WHERE k.sumber_data LIKE '%/detil/600'
  );

INSERT INTO informasi_bencana
  (kategori, judul, ringkasan, tanggal_publikasi, sumber_nama, sumber_url,
   status_verifikasi, diperiksa_pada, diperbarui_pada)
SELECT 'potensi',
       'BPBD memetakan 25 kelurahan rawan banjir',
       'Laporan Jurnal Indonesia mengutip BPBD Pangkalpinang: 25 kelurahan di tujuh kecamatan masuk pemetaan kerawanan. Rangkui memiliki enam kelurahan dan Tamansari lima. Ini informasi kerawanan/potensi, bukan laporan kejadian banjir. Sumber tidak menyediakan geometri batas untuk ditampilkan sebagai poligon.',
       '2026-11-18', 'Jurnal Indonesia (mengutip BPBD Pangkalpinang)',
       'https://jurnalindonesia.co/2026/11/18/rangkui-dan-tamansari-paling-rawan-banjir-bpbd-pangkalpinang-petakan-25-kelurahan/',
       'diberitakan', '2026-12-03', CURRENT_TIMESTAMP
WHERE NOT EXISTS (
  SELECT 1 FROM informasi_bencana
  WHERE sumber_url = 'https://jurnalindonesia.co/2026/11/18/rangkui-dan-tamansari-paling-rawan-banjir-bpbd-pangkalpinang-petakan-25-kelurahan/'
);

INSERT INTO informasi_bencana
  (kategori, judul, ringkasan, tanggal_publikasi, sumber_nama, sumber_url,
   status_verifikasi, diperiksa_pada, diperbarui_pada)
SELECT 'kesiapsiagaan',
       'Pemkot mengeruk saluran di daerah rawan banjir',
       'ANTARA melaporkan pengerukan dan pembersihan saluran oleh Pemkot, rencana pengerukan Sungai Rangkui, serta gotong royong membersihkan saluran. Ini berita kesiapsiagaan/mitigasi dan bukan laporan kejadian banjir.',
       '2026-11-24', 'ANTARA News Bangka Belitung',
       'https://babel.antaranews.com/amp/berita/597395/pangkalpinang-keruk-saluran-air-di-daerah-rawan-banjir',
       'terverifikasi', '2026-12-03', CURRENT_TIMESTAMP
WHERE NOT EXISTS (
  SELECT 1 FROM informasi_bencana
  WHERE sumber_url = 'https://babel.antaranews.com/amp/berita/597395/pangkalpinang-keruk-saluran-air-di-daerah-rawan-banjir'
);

-- The source article provides names but no polygons. Name variants remain unlinked until confirmed.
INSERT INTO wilayah_rawan_banjir
  (id_wilayah, kecamatan_sumber, kelurahan_sumber, catatan_pemetaan,
   sumber_nama, sumber_url, tanggal_publikasi, status_verifikasi, diperiksa_pada, diperbarui_pada)
SELECT w.id_wilayah, area.kecamatan, area.kelurahan,
       CASE
         WHEN w.id_wilayah IS NULL THEN 'Nama pada berita berbeda dari daftar wilayah basis data; belum dipadankan.'
         ELSE 'Nama disebut dalam pemetaan sumber; geometri batas wilayah belum tersedia.'
       END,
       'Jurnal Indonesia (mengutip BPBD Pangkalpinang)',
       'https://jurnalindonesia.co/2026/11/18/rangkui-dan-tamansari-paling-rawan-banjir-bpbd-pangkalpinang-petakan-25-kelurahan/',
       '2026-11-18', 'diberitakan', '2026-12-03', CURRENT_TIMESTAMP
FROM (
  SELECT 'Rangkui' AS kecamatan, 'Masjid Jamik' AS kelurahan
  UNION ALL SELECT 'Rangkui', 'Melintang'
  UNION ALL SELECT 'Rangkui', 'Pintu Air'
  UNION ALL SELECT 'Rangkui', 'Keramat'
  UNION ALL SELECT 'Rangkui', 'Bintang'
  UNION ALL SELECT 'Rangkui', 'Parit Lalang'
  UNION ALL SELECT 'Tamansari', 'Rawa Bangun'
  UNION ALL SELECT 'Tamansari', 'Batin Tikal'
  UNION ALL SELECT 'Tamansari', 'Kejaksaan'
  UNION ALL SELECT 'Tamansari', 'Opas Indah'
  UNION ALL SELECT 'Tamansari', 'Gedung Nasional'
  UNION ALL SELECT 'Gerunggang', 'Bukit Sari'
  UNION ALL SELECT 'Gerunggang', 'Tua Tunu Indah'
  UNION ALL SELECT 'Gerunggang', 'Air Kepala Tujuh'
  UNION ALL SELECT 'Gerunggang', 'Kacang Pedang'
  UNION ALL SELECT 'Pangkalbalam', 'Ampui'
  UNION ALL SELECT 'Pangkalbalam', 'Rejosari'
  UNION ALL SELECT 'Pangkalbalam', 'Lontong Pancur'
  UNION ALL SELECT 'Girimaya', 'Pasar Padi'
  UNION ALL SELECT 'Girimaya', 'Semabung Baru'
  UNION ALL SELECT 'Girimaya', 'Sriwijaya'
  UNION ALL SELECT 'Bukit Intan', 'Pasir Putih'
  UNION ALL SELECT 'Bukit Intan', 'Semabung Lama'
  UNION ALL SELECT 'Gabek', 'Air Selemba'
  UNION ALL SELECT 'Gabek', 'Jerambah Gantung'
) AS area
LEFT JOIN wilayah w
  ON w.kecamatan = area.kecamatan AND w.kelurahan = area.kelurahan
WHERE NOT EXISTS (
  SELECT 1 FROM wilayah_rawan_banjir existing
  WHERE existing.sumber_url = 'https://jurnalindonesia.co/2026/11/18/rangkui-dan-tamansari-paling-rawan-banjir-bpbd-pangkalpinang-petakan-25-kelurahan/'
    AND existing.kecamatan_sumber = area.kecamatan
    AND existing.kelurahan_sumber = area.kelurahan
);
