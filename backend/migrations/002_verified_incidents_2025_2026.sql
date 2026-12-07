-- Additive tables for one canonical incident with multiple source reports and locations.
-- Existing incident, region, facility, and historic rows are not deleted or replaced.

CREATE TABLE IF NOT EXISTS kejadian_banjir_sumber (
  id_sumber INT NOT NULL AUTO_INCREMENT,
  id_kejadian INT NOT NULL,
  sumber_nama VARCHAR(150) NOT NULL,
  sumber_url VARCHAR(500) NOT NULL,
  tanggal_publikasi DATE NULL,
  ringkasan TEXT NULL,
  penyebab TEXT NULL,
  jumlah_rumah_terdampak INT UNSIGNED NULL,
  jumlah_keluarga_terdampak INT UNSIGNED NULL,
  jumlah_warga_terdampak INT UNSIGNED NULL,
  status_verifikasi ENUM('terverifikasi', 'diberitakan', 'belum_terverifikasi')
    NOT NULL DEFAULT 'diberitakan',
  catatan_verifikasi TEXT NULL,
  dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_sumber),
  UNIQUE KEY uq_kejadian_sumber_url (id_kejadian, sumber_url(191)),
  KEY idx_sumber_publikasi (tanggal_publikasi),
  CONSTRAINT fk_kejadian_sumber_event FOREIGN KEY (id_kejadian)
    REFERENCES kejadian_banjir (id_kejadian) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS kejadian_banjir_lokasi (
  id_lokasi INT NOT NULL AUTO_INCREMENT,
  id_kejadian INT NOT NULL,
  id_sumber INT NOT NULL,
  id_wilayah INT NULL,
  kecamatan_sumber VARCHAR(100) NULL,
  nama_lokasi VARCHAR(200) NOT NULL,
  jenis_lokasi ENUM('kelurahan', 'kawasan', 'jalan', 'perumahan', 'lainnya')
    NOT NULL DEFAULT 'lainnya',
  rumah_terdampak INT UNSIGNED NULL,
  warga_terdampak INT UNSIGNED NULL,
  lokasi POINT NULL,
  catatan TEXT NULL,
  dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_lokasi),
  UNIQUE KEY uq_kejadian_lokasi_nama (id_kejadian, nama_lokasi),
  KEY idx_kejadian_lokasi_wilayah (id_wilayah),
  KEY idx_kejadian_lokasi_sumber (id_sumber),
  CONSTRAINT fk_kejadian_lokasi_event FOREIGN KEY (id_kejadian)
    REFERENCES kejadian_banjir (id_kejadian) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_kejadian_lokasi_sumber FOREIGN KEY (id_sumber)
    REFERENCES kejadian_banjir_sumber (id_sumber) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_kejadian_lokasi_wilayah FOREIGN KEY (id_wilayah)
    REFERENCES wilayah (id_wilayah) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

ALTER TABLE kejadian_banjir_lokasi
  ADD COLUMN IF NOT EXISTS kecamatan_sumber VARCHAR(100) NULL AFTER id_wilayah;

-- Each event is inserted once. The primary source URL is the idempotency key.
INSERT INTO kejadian_banjir
  (tanggal_kejadian, jenis_kejadian, kecamatan, kelurahan, sumber_data, lokasi,
   id_wilayah, status_verifikasi, tanggal_verifikasi, diperbarui_pada)
SELECT '2025-04-21', 'Banjir', NULL, NULL,
       'Sumber utama ANTARA/BNPB: https://www.antaranews.com/berita/4785949/bnpb-pangkalpinang-kembali-banjir-akibat-hujan-dan-pasang-laut',
       NULL, NULL, 'terverifikasi', '2026-12-03', CURRENT_TIMESTAMP
WHERE NOT EXISTS (
  SELECT 1 FROM kejadian_banjir
  WHERE sumber_data LIKE '%/berita/4785949/bnpb-pangkalpinang-kembali-banjir-akibat-hujan-dan-pasang-laut%'
);

INSERT INTO kejadian_banjir
  (tanggal_kejadian, jenis_kejadian, kecamatan, kelurahan, sumber_data, lokasi,
   id_wilayah, status_verifikasi, tanggal_verifikasi, diperbarui_pada)
SELECT '2025-12-04', 'Banjir akibat hujan lebat', NULL, NULL,
       'Sumber utama Pemerintah Kota Pangkalpinang: https://website.pangkalpinangkota.go.id/tim-gabungan-bereaksi-cepat-evakuasi-warga-terdampak-banjir/',
       NULL, NULL, 'terverifikasi', '2026-12-03', CURRENT_TIMESTAMP
WHERE NOT EXISTS (
  SELECT 1 FROM kejadian_banjir
  WHERE sumber_data LIKE '%/tim-gabungan-bereaksi-cepat-evakuasi-warga-terdampak-banjir%'
);

INSERT INTO kejadian_banjir
  (tanggal_kejadian, jenis_kejadian, kecamatan, kelurahan, sumber_data, lokasi,
   id_wilayah, status_verifikasi, tanggal_verifikasi, diperbarui_pada)
SELECT '2025-12-07', 'Banjir rob', NULL, NULL,
       'Sumber utama Bangka Pos (laporan 7 Desember): https://bangka.tribunnews.com/lokal/1671048/220-rumah-di-kelurahan-gedung-nasional-kota-pangkalpinang-terendam-banjir-rob',
       NULL, NULL, 'terverifikasi', '2026-12-03', CURRENT_TIMESTAMP
WHERE NOT EXISTS (
  SELECT 1 FROM kejadian_banjir
  WHERE sumber_data LIKE '%/1671048/220-rumah-di-kelurahan-gedung-nasional-kota-pangkalpinang-terendam-banjir-rob%'
);

INSERT INTO kejadian_banjir
  (tanggal_kejadian, jenis_kejadian, kecamatan, kelurahan, sumber_data, lokasi,
   id_wilayah, status_verifikasi, tanggal_verifikasi, diperbarui_pada)
SELECT '2026-01-04', 'Banjir rob', 'Taman Sari', 'Kampung Opas',
       'Sumber utama SiTABA - BWS Bangka Belitung: https://sitaba.pu.go.id/bencana-terkini/c4724824-1c8c-4261-9954-333b7ccc5626',
       ST_GeomFromText('POINT(106.117166 -2.126132)', 4326),
       NULL, 'terverifikasi', '2026-12-03', CURRENT_TIMESTAMP
WHERE NOT EXISTS (
  SELECT 1 FROM kejadian_banjir
  WHERE sumber_data LIKE '%/bencana-terkini/c4724824-1c8c-4261-9954-333b7ccc5626%'
);

UPDATE kejadian_banjir
SET tanggal_verifikasi = '2026-12-03'
WHERE tanggal_verifikasi = '2026-03-05'
  AND (
       sumber_data LIKE '%/berita/4785949/bnpb-pangkalpinang-kembali-banjir-akibat-hujan-dan-pasang-laut%'
    OR sumber_data LIKE '%/tim-gabungan-bereaksi-cepat-evakuasi-warga-terdampak-banjir%'
    OR sumber_data LIKE '%/1671048/220-rumah-di-kelurahan-gedung-nasional-kota-pangkalpinang-terendam-banjir-rob%'
    OR sumber_data LIKE '%/bencana-terkini/c4724824-1c8c-4261-9954-333b7ccc5626%'
  );

-- Source records preserve publication dates and each source's own reported figures.
INSERT INTO kejadian_banjir_sumber
  (id_kejadian, sumber_nama, sumber_url, tanggal_publikasi, ringkasan, penyebab,
   jumlah_rumah_terdampak, jumlah_keluarga_terdampak, jumlah_warga_terdampak,
   status_verifikasi, catatan_verifikasi)
SELECT k.id_kejadian, 'BPBD Kota Pangkalpinang',
       'https://www.bpbd.pangkalpinangkota.go.id/berita/read/4/2025/laporan-bencanakejadian-banjir-di-dataran-rendah-dikota-pangkalpinang',
       NULL, NULL, NULL, NULL, NULL, NULL, 'belum_terverifikasi',
       'Tautan resmi yang diberikan pengguna tidak dapat diakses saat pemeriksaan; rincian laporan tidak dikutip dari halaman ini.'
FROM kejadian_banjir k
WHERE k.sumber_data LIKE '%/berita/4785949/bnpb-pangkalpinang-kembali-banjir-akibat-hujan-dan-pasang-laut%'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir_sumber s
    WHERE s.id_kejadian = k.id_kejadian
      AND s.sumber_url = 'https://www.bpbd.pangkalpinangkota.go.id/berita/read/4/2025/laporan-bencanakejadian-banjir-di-dataran-rendah-dikota-pangkalpinang'
  );

INSERT INTO kejadian_banjir_sumber
  (id_kejadian, sumber_nama, sumber_url, tanggal_publikasi, ringkasan, penyebab,
   jumlah_rumah_terdampak, jumlah_keluarga_terdampak, jumlah_warga_terdampak,
   status_verifikasi)
SELECT k.id_kejadian, 'Basarnas Pangkalpinang',
       'https://pangkalpinang.basarnas.go.id/berita/tim-basarnas-babel-evakuasi-lansia-terjebak-banjir-di-pangkalpinang',
       '2025-04-21',
       'Basarnas mengevakuasi seorang warga lanjut usia yang sakit dan terjebak banjir di Semabung Baru; hujan lebat sejak siang memicu genangan di beberapa wilayah.',
       'Hujan lebat sejak siang.',
       NULL, NULL, NULL, 'terverifikasi'
FROM kejadian_banjir k
WHERE k.sumber_data LIKE '%/berita/4785949/bnpb-pangkalpinang-kembali-banjir-akibat-hujan-dan-pasang-laut%'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir_sumber s
    WHERE s.id_kejadian = k.id_kejadian
      AND s.sumber_url = 'https://pangkalpinang.basarnas.go.id/berita/tim-basarnas-babel-evakuasi-lansia-terjebak-banjir-di-pangkalpinang'
  );

INSERT INTO kejadian_banjir_sumber
  (id_kejadian, sumber_nama, sumber_url, tanggal_publikasi, ringkasan, penyebab,
   jumlah_rumah_terdampak, jumlah_keluarga_terdampak, jumlah_warga_terdampak,
   status_verifikasi)
SELECT k.id_kejadian, 'ANTARA (mengutip BNPB)',
       'https://www.antaranews.com/berita/4785949/bnpb-pangkalpinang-kembali-banjir-akibat-hujan-dan-pasang-laut',
       '2025-04-22',
       'BNPB melaporkan 447 keluarga terdampak di 12 kelurahan pada tujuh kecamatan; genangan sempat surut lalu meningkat kembali.',
       'Hujan deras diperparah gelombang pasang laut.',
       NULL, 447, NULL, 'terverifikasi'
FROM kejadian_banjir k
WHERE k.sumber_data LIKE '%/berita/4785949/bnpb-pangkalpinang-kembali-banjir-akibat-hujan-dan-pasang-laut%'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir_sumber s
    WHERE s.id_kejadian = k.id_kejadian
      AND s.sumber_url = 'https://www.antaranews.com/berita/4785949/bnpb-pangkalpinang-kembali-banjir-akibat-hujan-dan-pasang-laut'
  );

INSERT INTO kejadian_banjir_sumber
  (id_kejadian, sumber_nama, sumber_url, tanggal_publikasi, ringkasan, penyebab,
   jumlah_rumah_terdampak, jumlah_keluarga_terdampak, jumlah_warga_terdampak,
   status_verifikasi)
SELECT k.id_kejadian, 'Bangka Pos',
       'https://bangka.tribunnews.com/2025/04/21/hujan-deras-guyur-pangkalpinang-15-titik-dilaporkan-tergenang-air',
       '2025-04-21',
       'BPBD menyebut 15 titik mengalami genangan/banjir. Laporan menyebut Jalan Theresia, Gedung Nasional, Taman Sari, Pasar Pagi, Semabung Lama, Semabung Baru, Gandaria 1, dan Gandaria 2.',
       'Hujan deras sejak sekitar pukul 12.30 WIB.',
       NULL, NULL, NULL, 'diberitakan'
FROM kejadian_banjir k
WHERE k.sumber_data LIKE '%/berita/4785949/bnpb-pangkalpinang-kembali-banjir-akibat-hujan-dan-pasang-laut%'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir_sumber s
    WHERE s.id_kejadian = k.id_kejadian
      AND s.sumber_url = 'https://bangka.tribunnews.com/2025/04/21/hujan-deras-guyur-pangkalpinang-15-titik-dilaporkan-tergenang-air'
  );

INSERT INTO kejadian_banjir_sumber
  (id_kejadian, sumber_nama, sumber_url, tanggal_publikasi, ringkasan, penyebab,
   jumlah_rumah_terdampak, jumlah_keluarga_terdampak, jumlah_warga_terdampak,
   status_verifikasi, catatan_verifikasi)
SELECT k.id_kejadian, 'Pemerintah Kota Pangkalpinang',
       'https://website.pangkalpinangkota.go.id/tim-gabungan-bereaksi-cepat-evakuasi-warga-terdampak-banjir/',
       '2025-12-04',
       'Pemkot melaporkan sekitar 20 rumah terdampak, genangan sekitar 40 cm, dan beberapa wilayah termasuk Sriwijaya, Semabung Baru, Bukit Sari, Gedung Nasional, serta Bintang; pendataan saat itu masih berlangsung.',
       'Curah hujan tinggi sejak siang.',
       20, NULL, NULL, 'terverifikasi',
       'Jumlah rumah dan ketinggian genangan merupakan angka sekitar/awal; pendataan masih berlangsung saat laporan diterbitkan.'
FROM kejadian_banjir k
WHERE k.sumber_data LIKE '%/tim-gabungan-bereaksi-cepat-evakuasi-warga-terdampak-banjir%'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir_sumber s
    WHERE s.id_kejadian = k.id_kejadian
      AND s.sumber_url = 'https://website.pangkalpinangkota.go.id/tim-gabungan-bereaksi-cepat-evakuasi-warga-terdampak-banjir/'
  );

INSERT INTO kejadian_banjir_sumber
  (id_kejadian, sumber_nama, sumber_url, tanggal_publikasi, ringkasan, penyebab,
   jumlah_rumah_terdampak, jumlah_keluarga_terdampak, jumlah_warga_terdampak,
   status_verifikasi)
SELECT k.id_kejadian, 'ANTARA News Bangka Belitung',
       'https://babel.antaranews.com/berita/532648/sejumlah-kelurahan-di-pangkalpinang-banjir-akibat-hujan-lebat',
       '2025-12-04',
       'ANTARA melaporkan banjir/genangan di Sriwijaya, Semabung Baru, Bukit Sari, Perumahan Taman Surya, Kampung Bintang, dan area lain; pendataan rumah dan warga masih berjalan.',
       'Hujan lebat pada siang hari.',
       NULL, NULL, NULL, 'terverifikasi'
FROM kejadian_banjir k
WHERE k.sumber_data LIKE '%/tim-gabungan-bereaksi-cepat-evakuasi-warga-terdampak-banjir%'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir_sumber s
    WHERE s.id_kejadian = k.id_kejadian
      AND s.sumber_url = 'https://babel.antaranews.com/berita/532648/sejumlah-kelurahan-di-pangkalpinang-banjir-akibat-hujan-lebat'
  );

INSERT INTO kejadian_banjir_sumber
  (id_kejadian, sumber_nama, sumber_url, tanggal_publikasi, ringkasan, penyebab,
   jumlah_rumah_terdampak, jumlah_keluarga_terdampak, jumlah_warga_terdampak,
   status_verifikasi, catatan_verifikasi)
SELECT k.id_kejadian, 'Bangka Pos',
       'https://bangka.tribunnews.com/lokal/1671048/220-rumah-di-kelurahan-gedung-nasional-kota-pangkalpinang-terendam-banjir-rob',
       '2025-12-07',
       'BPBD menyampaikan data awal sekitar 220 rumah di Kelurahan Gedung Nasional terdampak; pasang maksimum diperkirakan berlanjut pada 8–9 Desember.',
       'Banjir rob akibat pasang maksimum air laut.',
       220, NULL, NULL, 'diberitakan',
       'Angka sekitar 220 rumah merupakan data awal pada 7 Desember, bukan tambahan terhadap total pembaruan 8 Desember.'
FROM kejadian_banjir k
WHERE k.sumber_data LIKE '%/1671048/220-rumah-di-kelurahan-gedung-nasional-kota-pangkalpinang-terendam-banjir-rob%'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir_sumber s
    WHERE s.id_kejadian = k.id_kejadian
      AND s.sumber_url = 'https://bangka.tribunnews.com/lokal/1671048/220-rumah-di-kelurahan-gedung-nasional-kota-pangkalpinang-terendam-banjir-rob'
  );

INSERT INTO kejadian_banjir_sumber
  (id_kejadian, sumber_nama, sumber_url, tanggal_publikasi, ringkasan, penyebab,
   jumlah_rumah_terdampak, jumlah_keluarga_terdampak, jumlah_warga_terdampak,
   status_verifikasi)
SELECT k.id_kejadian, 'Bangka Pos',
       'https://bangka.tribunnews.com/lokal/1671147/banjir-rob-makin-meluas-674-rumah-terendam-di-pangkalpinang',
       '2025-12-08',
       'BPBD melaporkan 674 rumah terdampak di tujuh titik/lokasi yang disebut dalam laporan; angka ini adalah pembaruan laporan 8 Desember, bukan tambahan terhadap catatan 220 rumah pada 7 Desember.',
       'Pasang maksimum air laut; genangan sekitar 20–50 cm.',
       674, NULL, NULL, 'diberitakan'
FROM kejadian_banjir k
WHERE k.sumber_data LIKE '%/1671048/220-rumah-di-kelurahan-gedung-nasional-kota-pangkalpinang-terendam-banjir-rob%'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir_sumber s
    WHERE s.id_kejadian = k.id_kejadian
      AND s.sumber_url = 'https://bangka.tribunnews.com/lokal/1671147/banjir-rob-makin-meluas-674-rumah-terendam-di-pangkalpinang'
  );

INSERT INTO kejadian_banjir_sumber
  (id_kejadian, sumber_nama, sumber_url, tanggal_publikasi, ringkasan, penyebab,
   jumlah_rumah_terdampak, jumlah_keluarga_terdampak, jumlah_warga_terdampak,
   status_verifikasi, catatan_verifikasi)
SELECT k.id_kejadian, 'ANTARA News Bangka Belitung',
       'https://babel.antaranews.com/berita/533290/bpbd-11-kelurahan-di-pangkalpinang-terdampak-banjir-rob',
       '2025-12-09',
       'ANTARA melaporkan banjir rob di sejumlah kelurahan dan mengaitkannya dengan pasang laut serta hujan lebat.',
       'Pasang laut tinggi disertai hujan lebat.',
       NULL, NULL, NULL, 'diberitakan',
       'Judul menyebut 11 kelurahan di empat kecamatan, sedangkan isi menamai 14 lokasi dalam empat kelompok kecamatan. Isi juga menempatkan Pasir Putih di Girimaya; daftar nama dan perbedaan administratif dipertahankan tanpa pemadanan asumtif.'
FROM kejadian_banjir k
WHERE k.sumber_data LIKE '%/1671048/220-rumah-di-kelurahan-gedung-nasional-kota-pangkalpinang-terendam-banjir-rob%'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir_sumber s
    WHERE s.id_kejadian = k.id_kejadian
      AND s.sumber_url = 'https://babel.antaranews.com/berita/533290/bpbd-11-kelurahan-di-pangkalpinang-terdampak-banjir-rob'
  );

INSERT INTO kejadian_banjir_sumber
  (id_kejadian, sumber_nama, sumber_url, tanggal_publikasi, ringkasan, penyebab,
   jumlah_rumah_terdampak, jumlah_keluarga_terdampak, jumlah_warga_terdampak,
   status_verifikasi)
SELECT k.id_kejadian, 'SiTABA - BWS Bangka Belitung (Ditjen SDA, Kementerian PU)',
       'https://sitaba.pu.go.id/bencana-terkini/c4724824-1c8c-4261-9954-333b7ccc5626',
       '2026-01-05',
       'SiTABA mencatat banjir rob di Kampung Opas; pasang-surut meningkatkan debit Sungai Rangkui dan air melimpas ke jalan serta permukiman. Petugas BWS melakukan penyisiran dan pendataan.',
       'Pasang-surut air laut meningkatkan debit Sungai Rangkui.',
       NULL, NULL, NULL, 'terverifikasi'
FROM kejadian_banjir k
WHERE k.sumber_data LIKE '%/bencana-terkini/c4724824-1c8c-4261-9954-333b7ccc5626%'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir_sumber s
    WHERE s.id_kejadian = k.id_kejadian
      AND s.sumber_url = 'https://sitaba.pu.go.id/bencana-terkini/c4724824-1c8c-4261-9954-333b7ccc5626'
  );

UPDATE kejadian_banjir_sumber
SET catatan_verifikasi = 'Jumlah rumah dan ketinggian genangan merupakan angka sekitar/awal; pendataan masih berlangsung saat laporan diterbitkan.'
WHERE sumber_url = 'https://website.pangkalpinangkota.go.id/tim-gabungan-bereaksi-cepat-evakuasi-warga-terdampak-banjir/'
  AND catatan_verifikasi IS NULL;

UPDATE kejadian_banjir_sumber
SET jumlah_rumah_terdampak = 220,
    catatan_verifikasi = 'Angka sekitar 220 rumah merupakan data awal pada 7 Desember, bukan tambahan terhadap total pembaruan 8 Desember.'
WHERE sumber_url = 'https://bangka.tribunnews.com/lokal/1671048/220-rumah-di-kelurahan-gedung-nasional-kota-pangkalpinang-terendam-banjir-rob'
  AND jumlah_rumah_terdampak IS NULL;

UPDATE kejadian_banjir_lokasi l
JOIN kejadian_banjir_sumber s ON s.id_sumber = l.id_sumber
SET l.catatan = 'Angka awal sekitar 220 rumah yang diberitakan pada 7 Desember; bukan tambahan pada total pembaruan 8 Desember.'
WHERE s.sumber_url = 'https://bangka.tribunnews.com/lokal/1671048/220-rumah-di-kelurahan-gedung-nasional-kota-pangkalpinang-terendam-banjir-rob'
  AND l.nama_lokasi = 'Gedung Nasional'
  AND l.catatan NOT LIKE '%sekitar%';

-- Location rows retain source names; only exact database matches receive an id_wilayah.
INSERT INTO kejadian_banjir_lokasi
  (id_kejadian, id_sumber, id_wilayah, nama_lokasi, jenis_lokasi, catatan)
SELECT k.id_kejadian, s.id_sumber, w.id_wilayah, area.nama, area.jenis,
       CASE WHEN w.id_wilayah IS NULL THEN 'Nama lokasi dipertahankan sesuai sumber; belum dipadankan ke wilayah administratif.' ELSE NULL END
FROM kejadian_banjir k
JOIN (
  SELECT 'Jalan Theresia' AS nama, 'jalan' AS jenis, 'https://bangka.tribunnews.com/2025/04/21/hujan-deras-guyur-pangkalpinang-15-titik-dilaporkan-tergenang-air' AS url
  UNION ALL SELECT 'Gedung Nasional', 'kelurahan', 'https://bangka.tribunnews.com/2025/04/21/hujan-deras-guyur-pangkalpinang-15-titik-dilaporkan-tergenang-air'
  UNION ALL SELECT 'Taman Sari', 'kawasan', 'https://bangka.tribunnews.com/2025/04/21/hujan-deras-guyur-pangkalpinang-15-titik-dilaporkan-tergenang-air'
  UNION ALL SELECT 'Pasar Pagi', 'kawasan', 'https://bangka.tribunnews.com/2025/04/21/hujan-deras-guyur-pangkalpinang-15-titik-dilaporkan-tergenang-air'
  UNION ALL SELECT 'Semabung Lama', 'kawasan', 'https://bangka.tribunnews.com/2025/04/21/hujan-deras-guyur-pangkalpinang-15-titik-dilaporkan-tergenang-air'
  UNION ALL SELECT 'Gandaria 1', 'kawasan', 'https://bangka.tribunnews.com/2025/04/21/hujan-deras-guyur-pangkalpinang-15-titik-dilaporkan-tergenang-air'
  UNION ALL SELECT 'Gandaria 2', 'kawasan', 'https://bangka.tribunnews.com/2025/04/21/hujan-deras-guyur-pangkalpinang-15-titik-dilaporkan-tergenang-air'
  UNION ALL SELECT 'Semabung Baru', 'kelurahan', 'https://pangkalpinang.basarnas.go.id/berita/tim-basarnas-babel-evakuasi-lansia-terjebak-banjir-di-pangkalpinang'
) AS area
  ON 1 = 1
JOIN kejadian_banjir_sumber s
  ON s.id_kejadian = k.id_kejadian AND s.sumber_url = area.url
LEFT JOIN wilayah w
  ON (area.nama = 'Gedung Nasional' AND w.kecamatan = 'Tamansari' AND w.kelurahan = area.nama)
  OR (area.nama = 'Semabung Baru' AND w.kecamatan = 'Girimaya' AND w.kelurahan = area.nama)
WHERE k.sumber_data LIKE '%/berita/4785949/bnpb-pangkalpinang-kembali-banjir-akibat-hujan-dan-pasang-laut%'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir_lokasi l
    WHERE l.id_kejadian = k.id_kejadian AND l.nama_lokasi = area.nama
  );

INSERT INTO kejadian_banjir_lokasi
  (id_kejadian, id_sumber, id_wilayah, nama_lokasi, jenis_lokasi, catatan)
SELECT k.id_kejadian, s.id_sumber, w.id_wilayah, area.nama, area.jenis,
       CASE WHEN w.id_wilayah IS NULL THEN 'Nama lokasi dipertahankan sesuai sumber; belum dipadankan ke wilayah administratif.' ELSE NULL END
FROM kejadian_banjir k
JOIN (
  SELECT 'Sriwijaya' AS nama, 'kelurahan' AS jenis
  UNION ALL SELECT 'Semabung Baru', 'kelurahan'
  UNION ALL SELECT 'Bukit Sari', 'kelurahan'
  UNION ALL SELECT 'Gedung Nasional', 'kelurahan'
  UNION ALL SELECT 'Bintang', 'kelurahan'
  UNION ALL SELECT 'Perumahan Taman Surya', 'perumahan'
  UNION ALL SELECT 'Kampung Bintang', 'kawasan'
  UNION ALL SELECT 'Gernas', 'kelurahan'
) AS area
  ON 1 = 1
JOIN kejadian_banjir_sumber s
  ON s.id_kejadian = k.id_kejadian
 AND s.sumber_url = 'https://website.pangkalpinangkota.go.id/tim-gabungan-bereaksi-cepat-evakuasi-warga-terdampak-banjir/'
LEFT JOIN wilayah w
  ON (area.nama = 'Sriwijaya' AND w.kecamatan = 'Girimaya' AND w.kelurahan = area.nama)
  OR (area.nama = 'Semabung Baru' AND w.kecamatan = 'Girimaya' AND w.kelurahan = area.nama)
  OR (area.nama = 'Bukit Sari' AND w.kecamatan = 'Gerunggang' AND w.kelurahan = area.nama)
  OR (area.nama = 'Gedung Nasional' AND w.kecamatan = 'Tamansari' AND w.kelurahan = area.nama)
  OR (area.nama = 'Bintang' AND w.kecamatan = 'Rangkui' AND w.kelurahan = area.nama)
WHERE k.sumber_data LIKE '%/tim-gabungan-bereaksi-cepat-evakuasi-warga-terdampak-banjir%'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir_lokasi l
    WHERE l.id_kejadian = k.id_kejadian AND l.nama_lokasi = area.nama
  );

INSERT INTO kejadian_banjir_lokasi
  (id_kejadian, id_sumber, id_wilayah, nama_lokasi, jenis_lokasi, rumah_terdampak, catatan)
SELECT k.id_kejadian, s.id_sumber, w.id_wilayah, 'Gedung Nasional', 'kelurahan', 220,
       'Angka awal sekitar 220 rumah yang diberitakan pada 7 Desember; bukan tambahan pada total pembaruan 8 Desember.'
FROM kejadian_banjir k
JOIN kejadian_banjir_sumber s
  ON s.id_kejadian = k.id_kejadian
 AND s.sumber_url = 'https://bangka.tribunnews.com/lokal/1671048/220-rumah-di-kelurahan-gedung-nasional-kota-pangkalpinang-terendam-banjir-rob'
LEFT JOIN wilayah w ON w.kecamatan = 'Tamansari' AND w.kelurahan = 'Gedung Nasional'
WHERE k.sumber_data LIKE '%/1671048/220-rumah-di-kelurahan-gedung-nasional-kota-pangkalpinang-terendam-banjir-rob%'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir_lokasi l
    WHERE l.id_kejadian = k.id_kejadian AND l.nama_lokasi = 'Gedung Nasional'
  );

INSERT INTO kejadian_banjir_lokasi
  (id_kejadian, id_sumber, id_wilayah, nama_lokasi, jenis_lokasi, rumah_terdampak, catatan)
SELECT k.id_kejadian, s.id_sumber, w.id_wilayah, area.nama, area.jenis, area.rumah,
       CASE WHEN w.id_wilayah IS NULL THEN 'Nama lokasi dipertahankan sesuai sumber; belum dipadankan ke wilayah administratif.' ELSE NULL END
FROM kejadian_banjir k
JOIN (
  SELECT 'Kampung Seberang' AS nama, 'kawasan' AS jenis, 197 AS rumah, NULL AS kelurahan
  UNION ALL SELECT 'Jalan Trem / Kelurahan Genas', 'jalan', 10, NULL
  UNION ALL SELECT 'Opas Indah', 'kelurahan', 230, 'Opas Indah'
  UNION ALL SELECT 'Pasir Putih', 'kelurahan', 52, 'Pasir Putih'
  UNION ALL SELECT 'Rejosari', 'kelurahan', 85, 'Rejosari'
  UNION ALL SELECT 'Residence Zikri & Perumahan Permata, Selindung', 'perumahan', 60, 'Selindung'
  UNION ALL SELECT 'Gang Kelapa, Pasar Padi', 'kawasan', 40, NULL
) AS area
  ON 1 = 1
JOIN kejadian_banjir_sumber s
  ON s.id_kejadian = k.id_kejadian
 AND s.sumber_url = 'https://bangka.tribunnews.com/lokal/1671147/banjir-rob-makin-meluas-674-rumah-terendam-di-pangkalpinang'
LEFT JOIN wilayah w ON w.kelurahan = area.kelurahan
WHERE k.sumber_data LIKE '%/1671048/220-rumah-di-kelurahan-gedung-nasional-kota-pangkalpinang-terendam-banjir-rob%'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir_lokasi l
    WHERE l.id_kejadian = k.id_kejadian AND l.nama_lokasi = area.nama
  );

INSERT INTO kejadian_banjir_lokasi
  (id_kejadian, id_sumber, id_wilayah, kecamatan_sumber, nama_lokasi, jenis_lokasi, catatan)
SELECT k.id_kejadian, s.id_sumber, w.id_wilayah, area.kecamatan, area.nama, area.jenis,
       CASE WHEN w.id_wilayah IS NULL THEN 'Daftar ANTARA memiliki ketidaksesuaian jumlah; nama tidak dipadankan tanpa kecocokan yang pasti.' ELSE NULL END
FROM kejadian_banjir k
JOIN (
  SELECT 'Jerambah Gantung' AS nama, 'kelurahan' AS jenis, 'Gabek' AS kecamatan
  UNION ALL SELECT 'Kapak Kulan', 'kelurahan', 'Gabek'
  UNION ALL SELECT 'Ketapang', 'kelurahan', 'Pangkalbalam'
  UNION ALL SELECT 'Ampui', 'kelurahan', 'Pangkalbalam'
  UNION ALL SELECT 'Sumberjo', 'kelurahan', 'Pangkalbalam'
  UNION ALL SELECT 'Rejo Sari', 'kelurahan', 'Pangkalbalam'
  UNION ALL SELECT 'Kampung Opas', 'kelurahan', 'Taman Sari'
  UNION ALL SELECT 'Trem', 'kelurahan', 'Taman Sari'
  UNION ALL SELECT 'Taman Sari', 'kelurahan', 'Taman Sari'
  UNION ALL SELECT 'Kampung Seberang', 'kelurahan', 'Taman Sari'
  UNION ALL SELECT 'Pasir Padi', 'kelurahan', 'Girimaya'
  UNION ALL SELECT 'Bukit Intan', 'kelurahan', 'Girimaya'
) AS area
  ON 1 = 1
JOIN kejadian_banjir_sumber s
  ON s.id_kejadian = k.id_kejadian
 AND s.sumber_url = 'https://babel.antaranews.com/berita/533290/bpbd-11-kelurahan-di-pangkalpinang-terdampak-banjir-rob'
LEFT JOIN wilayah w
  ON (area.nama = 'Jerambah Gantung' AND w.kecamatan = 'Gabek' AND w.kelurahan = area.nama)
  OR (area.nama = 'Ketapang' AND w.kecamatan = 'Pangkalbalam' AND w.kelurahan = area.nama)
  OR (area.nama = 'Ampui' AND w.kecamatan = 'Pangkalbalam' AND w.kelurahan = area.nama)
  OR (area.nama = 'Rejo Sari' AND w.kecamatan = 'Pangkalbalam' AND w.kelurahan = 'Rejosari')
WHERE k.sumber_data LIKE '%/1671048/220-rumah-di-kelurahan-gedung-nasional-kota-pangkalpinang-terendam-banjir-rob%'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir_lokasi l
    WHERE l.id_kejadian = k.id_kejadian AND l.nama_lokasi = area.nama
  )
  AND NOT (
    area.nama = 'Kampung Seberang'
    AND EXISTS (
      SELECT 1 FROM kejadian_banjir_lokasi existing
      WHERE existing.id_kejadian = k.id_kejadian
        AND existing.nama_lokasi = 'Kampung Seberang'
    )
  );

UPDATE kejadian_banjir_lokasi l
JOIN kejadian_banjir_sumber s ON s.id_sumber = l.id_sumber
SET l.kecamatan_sumber = CASE
  WHEN l.nama_lokasi IN ('Jerambah Gantung', 'Kapak Kulan') THEN 'Gabek'
  WHEN l.nama_lokasi IN ('Ketapang', 'Ampui', 'Sumberjo', 'Rejo Sari') THEN 'Pangkalbalam'
  WHEN l.nama_lokasi IN ('Kampung Opas', 'Trem', 'Taman Sari') THEN 'Taman Sari'
  WHEN l.nama_lokasi IN ('Pasir Padi', 'Bukit Intan') THEN 'Girimaya'
END
WHERE s.sumber_url = 'https://babel.antaranews.com/berita/533290/bpbd-11-kelurahan-di-pangkalpinang-terdampak-banjir-rob'
  AND l.nama_lokasi IN (
    'Jerambah Gantung', 'Kapak Kulan', 'Ketapang', 'Ampui', 'Sumberjo',
    'Rejo Sari', 'Kampung Opas', 'Trem', 'Taman Sari', 'Pasir Padi', 'Bukit Intan'
  );
