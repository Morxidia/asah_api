-- LEGACY SQLITE EXAMPLE. NOT THE CURRENT PRODUCTION SCHEMA.
-- Production schema: prisma/schema.prisma and prisma/migrations.
-- Historical schema sketch. See Prisma schema and migrations for PostgreSQL.

-- 1. Master Toko (Supplier / Store)
CREATE TABLE IF NOT EXISTS toko (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT NOT NULL UNIQUE,
  jenis TEXT NOT NULL,
  telp TEXT NOT NULL DEFAULT '',
  aktif INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. Master Barang (Ingredients / Goods)
CREATE TABLE IF NOT EXISTS barang (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT NOT NULL UNIQUE,
  jenis TEXT NOT NULL,
  stock REAL NOT NULL DEFAULT 0 CHECK (stock >= 0),
  min_stok REAL NOT NULL DEFAULT 1 CHECK (min_stok >= 0),
  satuan TEXT NOT NULL DEFAULT 'kg',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 3. Junction: Barang dan Toko (Harga & Vendor Utama per Barang)
CREATE TABLE IF NOT EXISTS barang_dan_toko (
  id_barang INTEGER NOT NULL,
  id_toko INTEGER NOT NULL,
  harga_satuan REAL NOT NULL DEFAULT 0 CHECK (harga_satuan >= 0),
  is_preferred INTEGER NOT NULL DEFAULT 0 CHECK (is_preferred IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (id_barang, id_toko),
  FOREIGN KEY (id_barang) REFERENCES barang(id) ON DELETE CASCADE,
  FOREIGN KEY (id_toko) REFERENCES toko(id) ON DELETE CASCADE
);

-- 4. Pesanan (Purchase / Restock Order Header)
CREATE TABLE IF NOT EXISTS pesanan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  id_toko INTEGER,
  tanggal TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ordered', 'completed', 'cancelled')),
  estimasi_total REAL NOT NULL DEFAULT 0 CHECK (estimasi_total >= 0),
  catatan TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (id_toko) REFERENCES toko(id) ON DELETE RESTRICT
);

-- 5. List Barang Pesanan (Order Line Items)
CREATE TABLE IF NOT EXISTS list_barang_pesanan (
  id_pesanan INTEGER NOT NULL,
  id_barang INTEGER NOT NULL,
  id_toko INTEGER,
  jumlah REAL NOT NULL CHECK (jumlah > 0),
  estimasi_harga_satuan REAL NOT NULL DEFAULT 0 CHECK (estimasi_harga_satuan >= 0),
  is_checked INTEGER NOT NULL DEFAULT 0 CHECK (is_checked IN (0, 1)),
  PRIMARY KEY (id_pesanan, id_barang),
  FOREIGN KEY (id_pesanan) REFERENCES pesanan(id) ON DELETE CASCADE,
  FOREIGN KEY (id_barang) REFERENCES barang(id) ON DELETE RESTRICT,
  FOREIGN KEY (id_toko) REFERENCES toko(id) ON DELETE SET NULL
);

-- 6. Barang Masuk (Incoming Goods / Stock-In Header)
CREATE TABLE IF NOT EXISTS barang_masuk (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  id_pesanan INTEGER,
  id_toko INTEGER,
  tanggal TEXT NOT NULL,
  total_biaya REAL NOT NULL DEFAULT 0 CHECK (total_biaya >= 0),
  catatan TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (id_pesanan) REFERENCES pesanan(id) ON DELETE SET NULL,
  FOREIGN KEY (id_toko) REFERENCES toko(id) ON DELETE RESTRICT
);

-- 7. List Barang Masuk (Incoming Goods Line Items)
CREATE TABLE IF NOT EXISTS list_barang_masuk (
  id_barang_masuk INTEGER NOT NULL,
  id_barang INTEGER NOT NULL,
  id_toko INTEGER,
  jumlah REAL NOT NULL CHECK (jumlah > 0),
  harga_dibayar REAL NOT NULL DEFAULT 0 CHECK (harga_dibayar >= 0),
  PRIMARY KEY (id_barang_masuk, id_barang),
  FOREIGN KEY (id_barang_masuk) REFERENCES barang_masuk(id) ON DELETE CASCADE,
  FOREIGN KEY (id_barang) REFERENCES barang(id) ON DELETE RESTRICT,
  FOREIGN KEY (id_toko) REFERENCES toko(id) ON DELETE SET NULL
);

-- 8. Barang Digunakan (Daily Kitchen Reconciliation Header)
CREATE TABLE IF NOT EXISTS barang_digunakan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tanggal TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  catatan TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 9. List Barang Digunakan (Daily Kitchen Line Items)
CREATE TABLE IF NOT EXISTS list_barang_digunakan (
  id_barang_digunakan INTEGER NOT NULL,
  id_barang INTEGER NOT NULL,
  carryover_kemarin REAL NOT NULL DEFAULT 0 CHECK (carryover_kemarin >= 0),
  diambil_gudang REAL NOT NULL DEFAULT 0 CHECK (diambil_gudang >= 0),
  sisa_akhir_hari REAL NOT NULL DEFAULT 0 CHECK (sisa_akhir_hari >= 0),
  jumlah REAL NOT NULL DEFAULT 0 CHECK (jumlah >= 0),
  PRIMARY KEY (id_barang_digunakan, id_barang),
  FOREIGN KEY (id_barang_digunakan) REFERENCES barang_digunakan(id) ON DELETE CASCADE,
  FOREIGN KEY (id_barang) REFERENCES barang(id) ON DELETE RESTRICT
);

-- 10. Checklist Penerimaan Barang
CREATE TABLE IF NOT EXISTS checklist_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teks TEXT NOT NULL UNIQUE,
  selesai INTEGER NOT NULL DEFAULT 0 CHECK (selesai IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
