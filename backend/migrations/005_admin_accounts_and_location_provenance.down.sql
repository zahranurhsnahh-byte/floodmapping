-- Roll back only the schema introduced by migration 005.
-- Export administrator and provenance data first if they must be retained.

ALTER TABLE fasilitas_bencana
  DROP COLUMN IF EXISTS sumber_koordinat,
  DROP COLUMN IF EXISTS ketepatan_lokasi,
  DROP COLUMN IF EXISTS alamat;

ALTER TABLE kejadian_banjir_lokasi
  DROP COLUMN IF EXISTS sumber_koordinat,
  DROP COLUMN IF EXISTS ketepatan_lokasi;

ALTER TABLE kejadian_banjir
  DROP COLUMN IF EXISTS sumber_koordinat,
  DROP COLUMN IF EXISTS ketepatan_lokasi,
  DROP COLUMN IF EXISTS deskripsi;

DROP TABLE IF EXISTS admin_users;
