-- Add newly found incident reports without replacing historic or existing rows.
-- Reports about an already recorded flood are attached to that canonical incident.

INSERT INTO kejadian_banjir
  (tanggal_kejadian, jenis_kejadian, kecamatan, kelurahan, sumber_data, lokasi,
   id_wilayah, status_verifikasi, tanggal_verifikasi, diperbarui_pada)
SELECT '2025-06-22', 'Banjir akibat hujan deras', 'Gerunggang', 'Bukit Merapin',
       'Sumber Babel Aktual: https://babelaktual.com/puluhan-rumah-terendam-banjir-warga-desak-solusi-dari-pemkot-pangkalpinang/',
       NULL, w.id_wilayah, 'belum_terverifikasi', NULL, CURRENT_TIMESTAMP
FROM wilayah w
WHERE w.kecamatan = 'Gerunggang' AND w.kelurahan = 'Bukit Merapin'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir k
    WHERE k.sumber_data LIKE '%/puluhan-rumah-terendam-banjir-warga-desak-solusi-dari-pemkot-pangkalpinang/%'
  )
UNION ALL
SELECT '2025-06-22', 'Banjir akibat hujan deras', 'Gerunggang', 'Bukit Merapin',
       'Sumber Babel Aktual: https://babelaktual.com/puluhan-rumah-terendam-banjir-warga-desak-solusi-dari-pemkot-pangkalpinang/',
       NULL, NULL, 'belum_terverifikasi', NULL, CURRENT_TIMESTAMP
WHERE NOT EXISTS (
    SELECT 1 FROM wilayah w
    WHERE w.kecamatan = 'Gerunggang' AND w.kelurahan = 'Bukit Merapin'
  )
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir k
    WHERE k.sumber_data LIKE '%/puluhan-rumah-terendam-banjir-warga-desak-solusi-dari-pemkot-pangkalpinang/%'
  );

INSERT INTO kejadian_banjir_sumber
  (id_kejadian, sumber_nama, sumber_url, tanggal_publikasi, ringkasan, penyebab,
   jumlah_rumah_terdampak, jumlah_keluarga_terdampak, jumlah_warga_terdampak,
   status_verifikasi, catatan_verifikasi)
SELECT k.id_kejadian, 'Bangka Pos',
       'https://bangka.tribunnews.com/2025/04/22/ratusan-rumah-terdampak-banjir-di-pangkalpinang-kemarin-wilayah-bukit-sari-terparah',
       '2025-04-22',
       'Bangka Pos melaporkan lebih dari 470 rumah terdampak; Bukit Sari disebut paling parah dengan sekitar 102 rumah di tiga RT, serta dampak di sejumlah lokasi lain.',
       'Hujan deras pada 21 April 2025.',
       NULL, NULL, NULL, 'diberitakan',
       'Jumlah rumah disebut lebih dari 470, bukan angka pasti; tidak disimpan sebagai hitungan eksak.'
FROM kejadian_banjir k
WHERE k.sumber_data LIKE '%/berita/4785949/bnpb-pangkalpinang-kembali-banjir-akibat-hujan-dan-pasang-laut%'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir_sumber s
    WHERE s.id_kejadian = k.id_kejadian
      AND s.sumber_url = 'https://bangka.tribunnews.com/2025/04/22/ratusan-rumah-terdampak-banjir-di-pangkalpinang-kemarin-wilayah-bukit-sari-terparah'
  );

INSERT INTO kejadian_banjir_sumber
  (id_kejadian, sumber_nama, sumber_url, tanggal_publikasi, ringkasan, penyebab,
   jumlah_rumah_terdampak, jumlah_keluarga_terdampak, jumlah_warga_terdampak,
   status_verifikasi, catatan_verifikasi)
SELECT k.id_kejadian, 'Babel Aktual',
       'https://babelaktual.com/puluhan-rumah-terendam-banjir-warga-desak-solusi-dari-pemkot-pangkalpinang/',
       '2025-06-22',
       'Media melaporkan puluhan rumah di Perumahan Taman Surya, Kelurahan Bukit Merapin, Kecamatan Gerunggang terendam; tinggi air disebut hampir satu meter.',
       'Hujan deras pada 22 Juni 2025.',
       NULL, NULL, NULL, 'diberitakan',
       'Laporan media yang diperiksa; jumlah rumah tidak dirinci dan belum ditemukan konfirmasi sumber primer saat penelusuran.'
FROM kejadian_banjir k
WHERE k.sumber_data LIKE '%/puluhan-rumah-terendam-banjir-warga-desak-solusi-dari-pemkot-pangkalpinang/%'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir_sumber s
    WHERE s.id_kejadian = k.id_kejadian
      AND s.sumber_url = 'https://babelaktual.com/puluhan-rumah-terendam-banjir-warga-desak-solusi-dari-pemkot-pangkalpinang/'
  );

INSERT INTO kejadian_banjir_lokasi
  (id_kejadian, id_sumber, id_wilayah, kecamatan_sumber, nama_lokasi, jenis_lokasi, catatan)
SELECT k.id_kejadian, s.id_sumber, w.id_wilayah, 'Gerunggang',
       'Perumahan Taman Surya', 'perumahan',
       'Sumber menyebut Kelurahan Bukit Merapin, Kecamatan Gerunggang; lokasi perumahan tidak memiliki koordinat.'
FROM kejadian_banjir k
JOIN kejadian_banjir_sumber s
  ON s.id_kejadian = k.id_kejadian
 AND s.sumber_url = 'https://babelaktual.com/puluhan-rumah-terendam-banjir-warga-desak-solusi-dari-pemkot-pangkalpinang/'
LEFT JOIN wilayah w
  ON w.kecamatan = 'Gerunggang' AND w.kelurahan = 'Bukit Merapin'
WHERE k.sumber_data LIKE '%/puluhan-rumah-terendam-banjir-warga-desak-solusi-dari-pemkot-pangkalpinang/%'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir_lokasi l
    WHERE l.id_kejadian = k.id_kejadian
      AND l.nama_lokasi = 'Perumahan Taman Surya'
  );

INSERT INTO kejadian_banjir_sumber
  (id_kejadian, sumber_nama, sumber_url, tanggal_publikasi, ringkasan, penyebab,
   jumlah_rumah_terdampak, jumlah_keluarga_terdampak, jumlah_warga_terdampak,
   status_verifikasi, catatan_verifikasi)
SELECT k.id_kejadian, 'Kompas.com',
       'https://regional.kompas.com/read/2025/12/07/214528278/hujan-deras-ribuan-rumah-di-pangkalpinang-terendam-banjir',
       '2025-12-07',
       'Kompas melaporkan banjir pada Minggu siang setelah hujan deras dan air laut pasang, termasuk Gedung Nasional, Kampung Bintang, Kampung Opas, Kampak, Bukit Tani, dan Selindung.',
       'Hujan deras dan air laut pasang/banjir rob.',
       NULL, NULL, NULL, 'diberitakan',
       'Judul menyebut ribuan rumah tanpa angka rinci; jumlah tidak disimpan sebagai hitungan eksak dan laporan ditautkan ke rangkaian rob 7–9 Desember yang sudah tercatat.'
FROM kejadian_banjir k
WHERE k.sumber_data LIKE '%/1671048/220-rumah-di-kelurahan-gedung-nasional-kota-pangkalpinang-terendam-banjir-rob%'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir_sumber s
    WHERE s.id_kejadian = k.id_kejadian
      AND s.sumber_url = 'https://regional.kompas.com/read/2025/12/07/214528278/hujan-deras-ribuan-rumah-di-pangkalpinang-terendam-banjir'
  );

INSERT INTO kejadian_banjir_lokasi
  (id_kejadian, id_sumber, nama_lokasi, jenis_lokasi, catatan)
SELECT k.id_kejadian, s.id_sumber, area.nama, 'kawasan',
       'Nama kawasan sesuai laporan Kompas; tidak dipadankan ke wilayah administratif dan tidak memiliki koordinat.'
FROM kejadian_banjir k
JOIN kejadian_banjir_sumber s
  ON s.id_kejadian = k.id_kejadian
 AND s.sumber_url = 'https://regional.kompas.com/read/2025/12/07/214528278/hujan-deras-ribuan-rumah-di-pangkalpinang-terendam-banjir'
JOIN (
  SELECT 'Kampung Bintang' AS nama
  UNION ALL SELECT 'Kampak'
  UNION ALL SELECT 'Bukit Tani'
  UNION ALL SELECT 'Selindung'
) AS area
  ON 1 = 1
WHERE k.sumber_data LIKE '%/1671048/220-rumah-di-kelurahan-gedung-nasional-kota-pangkalpinang-terendam-banjir-rob%'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir_lokasi l
    WHERE l.id_kejadian = k.id_kejadian AND l.nama_lokasi = area.nama
  );

INSERT INTO kejadian_banjir_sumber
  (id_kejadian, sumber_nama, sumber_url, tanggal_publikasi, ringkasan, penyebab,
   jumlah_rumah_terdampak, jumlah_keluarga_terdampak, jumlah_warga_terdampak,
   status_verifikasi, catatan_verifikasi)
SELECT k.id_kejadian, 'ANTARA News Bangka Belitung',
       'https://babel.antaranews.com/berita/533107/babel-bantu-1000-warga-korban-banjir-rob',
       '2025-12-08',
       'ANTARA mengutip Gubernur Babel bahwa sekitar 1.000 warga terdampak banjir rob pada Minggu, 7 Desember; bantuan dan posko disiapkan.',
       'Air pasang laut, dengan hujan lebat turut disebut dalam penanganan.',
       NULL, NULL, 1000, 'diberitakan',
       'Angka 1.000 adalah jumlah korban menurut pernyataan gubernur yang dikutip ANTARA, bukan jumlah rumah; tidak dijumlahkan dengan laporan lain.'
FROM kejadian_banjir k
WHERE k.sumber_data LIKE '%/1671048/220-rumah-di-kelurahan-gedung-nasional-kota-pangkalpinang-terendam-banjir-rob%'
  AND NOT EXISTS (
    SELECT 1 FROM kejadian_banjir_sumber s
    WHERE s.id_kejadian = k.id_kejadian
      AND s.sumber_url = 'https://babel.antaranews.com/berita/533107/babel-bantu-1000-warga-korban-banjir-rob'
  );
