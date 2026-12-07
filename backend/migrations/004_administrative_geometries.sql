-- Additive storage for sourced administrative boundary GeoJSON imports.
-- Previous imports are retained; only one version per region is active for map display.

CREATE TABLE IF NOT EXISTS wilayah_geometri (
  id_geometri INT NOT NULL AUTO_INCREMENT,
  id_wilayah INT NOT NULL,
  geometri MULTIPOLYGON NOT NULL,
  sumber_nama VARCHAR(150) NOT NULL,
  sumber_url VARCHAR(500) NOT NULL,
  tanggal_data DATE NULL,
  aktif TINYINT(1) NOT NULL DEFAULT 1,
  diimpor_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_geometri),
  KEY idx_wilayah_geometri_active (id_wilayah, aktif),
  CONSTRAINT fk_wilayah_geometri_region FOREIGN KEY (id_wilayah)
    REFERENCES wilayah (id_wilayah) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
