# FloodMapping Pangkalpinang

Portal informasi geografis kebencanaan. Frontend React dan API Express berjalan sebagai dua aplikasi terpisah serta menggunakan database MariaDB/MySQL `floodmapping` yang sudah ada.

## Database dan sumber informasi

Audit baca-saja terakhir menemukan 15 kejadian, 40 catatan lokasi terdampak, 4 fasilitas, dan 42 kelurahan. Satu kejadian dan dua fasilitas memiliki POINT SRID 4326; 14 kejadian, 40 lokasi terdampak, dan 2 fasilitas belum memiliki koordinat. Tidak ada polygon batas aktif. Tiga titik yang ada belum otomatis dianggap terverifikasi—sumber dan ketepatannya perlu diperiksa sebelum dipromosikan. Audit tidak mengubah data.

Layer batas peta menggunakan snapshot GeoJSON dari **Badan Informasi Geospasial (BIG)**, *Geodatabase data batas wilayah administrasi nasional*, edisi Juni 2026, SRID 4326. Sumber: [batas kecamatan](https://geoservices.big.go.id/rbi/rest/services/BATASWILAYAH/BATAS_KECAMATAN_AR/MapServer/0) dan [batas desa/kelurahan](https://geoservices.big.go.id/rbi/rest/services/BATASWILAYAH/BATAS_DESAKEL_AR/MapServer/0). Snapshot berisi 7 polygon kecamatan dan 42 polygon kelurahan di `frontend/public/data/pangkalpinang-administrative-boundaries.json`; geometri hanya ditambahkan ke tampilan peta, bukan ditulis ke database. Empat puluh nama cocok persis dengan tabel wilayah aplikasi. Dua nama dari BIG (`Bukit Merapen` dan `Tua Tunu Indah`) belum cocok dengan nama lokal (`Bukit Merapin` dan `Tuatunu`), sehingga tidak dipadankan otomatis ke kejadian.

Endpoint publik tetap membaca skema lama: bila kolom metadata dari migrasi 005 belum tersedia, API mengirim `null` untuk deskripsi/alamat/sumber koordinat dan status lokasi “belum terverifikasi” untuk titik yang ada. Endpoint pengelolaan admin memerlukan migrasi 005. Setelah migrasi, mulai ulang backend agar pemeriksaan kolom mengikuti skema terbaru.

Sumber BPBD yang diperiksa pada 3 Desember 2026 memuat laporan banjir pada 17–18 Desember 2024. Enam catatan wilayah/kejadian dari halaman BPBD yang terverifikasi namun belum ada di sampel awal ditambahkan sebagai baris baru; empat baris lama tetap dipertahankan. Berita 18 November 2026 tentang 25 kelurahan rawan dan berita ANTARA 24 November 2026 tentang pengerukan saluran dikategorikan sebagai potensi/kesiapsiagaan, bukan kejadian banjir.

Nama “Tua Tunu Indah” dan “Air Selemba” pada artikel tidak sama persis dengan nama wilayah di database. Keduanya tetap tampil dengan ejaan sumber dan belum dipadankan. Tidak dibuat koordinat maupun poligon untuk wilayah rawan.

Migrasi hanya menambah kolom metadata dan tabel informasi, kemudian memasukkan data baru dari sumber yang diperiksa. Migrasi tidak menghapus database/tabel/baris dan tidak menimpa empat catatan lama. Sebelum mengimpor, disarankan mengekspor cadangan database dari phpMyAdmin.

## Migrasi Command Center pada database yang sudah ada

Untuk database `floodmapping` yang sudah digunakan aplikasi ini, **jangan impor ulang migrasi historis 001–005**. Migrasi tersebut pernah menambahkan data dari sumber yang diverifikasi; menjalankannya kembali bukan bagian dari pemasangan Command Center.

Jalankan migrasi tambahan Command Center dari terminal backend:

```powershell
cd C:\xampp2\htdocs\floodmapping\backend
npm run migrate:command-center
```

Runner memeriksa `DB_NAME=floodmapping`, memakai lock agar tidak berjalan bersamaan, menambahkan hanya kolom yang belum ada, lalu menjalankan definisi tabel 006 dengan `CREATE TABLE IF NOT EXISTS`. Tidak ada perintah `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, atau `DROP` terhadap data lama; kolom baru mengikuti nilai `NULL`/default skemanya. Migrasi dapat dijalankan ulang. Pastikan tabel dasar termasuk `admin_users` sudah tersedia dan siapkan cadangan database sebelum perubahan skema.

File migrasi 001–005 menjelaskan riwayat skema dan data proyek. Khususnya, jangan menjalankan `005_admin_accounts_and_location_provenance.down.sql` kecuali rollback itu memang direncanakan dengan cadangan, karena file tersebut menghapus tabel/kolom terkait.

Migrasi historis menambahkan status/tanggal verifikasi dan waktu pembaruan, tabel informasi serta kerawanan, tabel sumber/lokasi kejadian, dan data kejadian yang sebelumnya diverifikasi. Kejadian kanonis disimpan terpisah dari laporan dan lokasi jamak agar statistik tidak menghitung berita/lokasi sebagai kejadian baru. Detail sumber dan ejaan wilayah yang belum cocok dipertahankan pada catatan sumber.

Migrasi kelima menambah `admin_users` serta kolom alamat, deskripsi, status ketepatan lokasi, dan sumber koordinat. Nilai koordinat lama tidak ditandai terverifikasi secara otomatis. File `005_admin_accounts_and_location_provenance.down.sql` hanya untuk rollback terencana: file itu menghapus kolom metadata tersebut dan tabel akun admin, jadi ekspor data admin/provenance dan cadangan dahulu.

### Catatan verifikasi kejadian 2025–2026

- **21 April 2025:** satu peristiwa yang dilaporkan Basarnas pada 21 April, ANTARA/BNPB pada 22 April, dan Bangka Pos pada 21 serta 22 April. Bangka Pos pada 22 April menyebut lebih dari 470 rumah tanpa angka pasti; angka itu disimpan sebagai ringkasan, bukan nilai numerik eksak. Tautan BPBD tidak dapat diakses saat pemeriksaan dan diberi label belum terverifikasi.
- **22 Juni 2025:** Babel Aktual melaporkan puluhan rumah di Perumahan Taman Surya, Bukit Merapin, Gerunggang, terendam setelah hujan deras. Jumlah rumah tidak dirinci; karena belum ada konfirmasi sumber primer, kejadian ditampilkan dengan status belum terverifikasi dan tanpa koordinat.
- **4 Desember 2025:** satu peristiwa hujan lebat, dilaporkan Pemerintah Kota dan ANTARA.
- **7–9 Desember 2025:** satu rangkaian banjir rob. Laporan menyebut data awal 220 rumah, pembaruan Bangka Pos 674 rumah di tujuh lokasi, ANTARA pada 8 Desember mengutip sekitar 1.000 warga terdampak, dan Kompas menyebut “ribuan rumah” tanpa angka terperinci. Angka dari laporan berbeda disimpan menurut sumbernya dan tidak dijumlahkan. ANTARA pada 9 Desember menyebut 11 kelurahan, tetapi isi menamai 14 lokasi; perbedaan ini dipertahankan dalam catatan sumber.
- **4 Januari 2026:** satu kejadian banjir rob di Kampung Opas menurut SiTABA/BWS, dilaporkan pada 5 Januari. Koordinat pada sumber disimpan sebagai longitude `106.117166`, latitude `-2.126132` (POINT memakai urutan longitude lalu latitude). Nama kelurahan/kecamatan dari sumber tidak dipaksa cocok dengan nama wilayah database.

Penelusuran tambahan pada indeks ANTARA hingga 3 Desember 2026 tidak menemukan laporan kejadian banjir Pangkalpinang lain yang dapat diverifikasi setelah catatan SiTABA 4 Januari 2026. Berita pengerukan sungai, peringatan cuaca, dan kegiatan kesiapsiagaan tidak dihitung sebagai kejadian aktual. Tidak ada koordinat perkiraan untuk lokasi yang tidak memiliki titik resmi. Laporan media tunggal diberi status “diberitakan” pada sumber dan “belum terverifikasi” pada kejadian.

## Login dan akun admin

Admin disimpan di tabel `admin_users`; tidak ada akun atau password bawaan. `npm run create-admin` membuat tabel ini dengan `CREATE TABLE IF NOT EXISTS` bila belum ada, menggunakan struktur yang sama dengan migrasi 005. Proses itu hanya menyentuh tabel `admin_users`; tidak menghapus atau mengubah tabel/data lain. Migrasi 005 tetap diperlukan untuk kolom metadata lokasi yang dipakai fitur pengelolaan admin lainnya.

1. Di terminal backend, salin `.env.example` sebagai `.env` jika file tersebut belum ada, lalu buka:

   ```powershell
   cd C:\xampp2\htdocs\floodmapping\backend
   if (-not (Test-Path .env)) { Copy-Item .env.example .env }
   notepad .env
   ```

   Pastikan `DB_NAME=floodmapping` dan isi `DB_HOST`, `DB_PORT`, `DB_USER`, serta `DB_PASSWORD` sesuai koneksi MySQL/MariaDB yang sudah ada. Perintah pembuatan akun menolak `DB_NAME` selain `floodmapping`.

2. Buat akun pertama dari terminal interaktif:

   ```powershell
   cd C:\xampp2\htdocs\floodmapping\backend
   npm run create-admin
   ```

   Username/email dan password diminta langsung; input password tidak ditampilkan. Password harus minimal 12 karakter dan maksimal 72 byte UTF-8 serta disimpan sebagai hash bcrypt. Tabel dibuat secara idempoten; perintah hanya membuat akun pertama dan tidak mengganti akun yang sudah ada. Jalankan lewat terminal tepercaya, bukan endpoint publik.
3. Untuk deployment production, tetapkan `ADMIN_SESSION_SECRET` yang acak dan rahasia. Jika fitur akun/laporan masyarakat dipakai di production, tetapkan juga `USER_SESSION_SECRET` yang berbeda dan minimal 32 byte. Secret tidak dicetak oleh perintah pembuatan akun. Jangan commit atau bagikan `.env`.
4. Mulai ulang backend, buka **Login Admin** pada halaman utama, lalu masuk dengan akun yang dibuat. Sesi memakai cookie HttpOnly, SameSite Strict, berakhir otomatis, dan dicabut saat logout; cookie Secure aktif untuk production, jadi gunakan HTTPS.

Login admin tidak menyimpan password atau token sesi di frontend. API admin memeriksa akun database dan semua endpoint perubahan dilindungi sesi administrator.

Admin dapat melihat ringkasan statistik, menambah/memperbarui/menghapus kejadian dan fasilitas, mengelola wilayah serta informasi/risiko, meninjau daftar verifikasi, dan mengunduh laporan CSV. Penghapusan kejadian meminta konfirmasi dan menghapus catatan lokasi/sumber terkait dalam transaksi. Titik koordinat dipilih lewat peta atau formulir, disimpan sebagai `POINT(longitude latitude)` SRID 4326, wajib berpasangan, dan memerlukan sumber; koordinat boleh tetap kosong.

Command Center menambahkan akun masyarakat, laporan dengan status dan riwayat, unggahan bukti privat (JPEG/PNG/WebP hingga 5 MB), pengumuman, area risiko yang memiliki sumber, metadata fasilitas/kejadian, notifikasi admin, audit aktivitas, analitik, serta ekspor CSV/XLSX/PDF. Unggahan berada di `backend/uploads/laporan` dan tidak disajikan sebagai direktori publik. Laporan yang dikirim masyarakat menunggu verifikasi admin; tidak ada laporan contoh yang dibuat.

Pada tab admin **Batas GeoJSON**, administrator dapat mengimpor `FeatureCollection` Polygon/MultiPolygon yang memiliki URL dan nama sumber, serta properti kecamatan dan kelurahan. GeoJSON harus memakai koordinat longitude-latitude dalam WGS 84/SRID 4326 dan nama wilayah yang cocok dengan database. Fitur yang tidak cocok dilaporkan dan dilewati. Versi batas sebelumnya tetap tersimpan; hanya versi aktif yang dipakai peta. Data batas tidak otomatis membuat klasifikasi rawan dan tidak menggantikan titik kejadian.

## Menjalankan aplikasi

MySQL/MariaDB harus aktif. Jalankan aplikasi di **dua terminal terpisah**.
Untuk pengembangan XAMPP lokal, `backend/.env` perlu menunjuk ke `127.0.0.1:3306`, database `floodmapping`, dan kredensial MySQL lokal. Gunakan `DB_SSL=false` untuk MariaDB lokal; aktifkan `DB_SSL=true` hanya bila server database remote memang mewajibkan TLS. Frontend memakai `VITE_API_URL=http://localhost:3001/api` (nilai bawaan yang sama jika variabel tidak disetel).

### Terminal 1 — backend API

```powershell
cd C:\xampp2\htdocs\floodmapping\backend
npm install
npm run dev
```

API: `http://localhost:3001`. Pemeriksaan koneksi: `http://localhost:3001/api/health`.

### Terminal 2 — frontend

```powershell
cd C:\xampp2\htdocs\floodmapping\frontend
npm install
npm run dev
```

Buka alamat Vite yang ditampilkan (biasanya `http://localhost:5173`). Peta dasar OpenStreetMap membutuhkan koneksi internet.

## Pengujian

```powershell
cd C:\xampp2\htdocs\floodmapping\backend
npm test
```

```powershell
cd C:\xampp2\htdocs\floodmapping\frontend
npm run lint
npm run build
```

## Fitur dan endpoint

- Ringkasan memisahkan kejadian aktual, wilayah rawan, potensi, dan kesiapsiagaan; waktu data diperbarui dan sumber diperiksa ditampilkan terpisah.
- Peta menyediakan filter tahun, kecamatan, kelurahan, dan jenis kejadian; pencarian serta daftar kejadian, fasilitas, wilayah rawan, kecamatan, dan kelurahan. Memilih item menggeser peta jika koordinat atau polygon sumber tersedia. Marker memiliki label dan popup.
- Layer kejadian, fasilitas, wilayah rawan, batas kecamatan, dan batas kelurahan dapat dinyalakan atau dimatikan. Kejadian tanpa titik dapat memakai polygon kelurahan sebagai area perkiraan hanya jika batas administratif bersumber tersedia; label peta menegaskan bahwa polygon bukan titik kejadian persis.
- Polygon kerawanan harus memiliki geometri dan sumber spasialnya sendiri. Batas administratif tidak digunakan sebagai polygon risiko hanya karena sebuah kelurahan disebut dalam catatan rawan. Jika polygon risiko belum tersedia, peta menjelaskannya dan daftar catatan tetap dapat dicari.
- Jumlah marker dan polygon yang dapat dipetakan, jumlah catatan yang belum dapat dipetakan, serta jumlah geometri batas yang tersedia ditampilkan pada panel. Database masih memiliki 0/7 polygon kecamatan dan 0/42 polygon kelurahan; peta memakai 7/7 dan 42/42 polygon BIG yang bersumber, dengan 40 nama kelurahan cocok persis. Database memiliki 0/25 polygon kerawanan. Koordinat BPBD serta Damkar belum terverifikasi; keduanya tetap ada di daftar dan tidak diberi marker buatan.
- Riwayat dapat difilter berdasarkan tahun, bulan, kecamatan, kelurahan, jenis, dan rentang tanggal; urutan memakai tanggal kejadian.
- Analisis merangkum kejadian dan wilayah rawan; jarak memakai `ST_Distance_Sphere` MariaDB dan hanya tersedia untuk pasangan POINT SRID 4326.
- Endpoint publik: `/api/dashboard`, `/api/kejadian`, `/api/wilayah`, `/api/wilayah-geometri`, `/api/wilayah-rawan`, `/api/fasilitas`, `/api/informasi-bencana`, `/api/analisis`, `/api/analisis/jarak`.
- Login/logout berada di `/api/admin/login` dan `/api/admin/logout`. Endpoint perubahan `/api/admin/*`, termasuk `/api/admin/wilayah-geometri/impor`, dilindungi sesi cookie administrator.
- Endpoint laporan masyarakat menggunakan `/api/akun/*` dan `/api/laporan`; `/api/admin/command/*` menangani verifikasi, pengumuman, fasilitas/area, notifikasi, aktivitas, analitik, dan ekspor. Semua endpoint admin tetap memerlukan sesi administrator.
