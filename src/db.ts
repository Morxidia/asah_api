import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const serverRoot = join(here, '..')
const dataDir = process.env.DB_PATH ? dirname(process.env.DB_PATH) : join(serverRoot, 'data')
const dbPath = process.env.DB_PATH ?? join(dataDir, 'app.db')

mkdirSync(dataDir, { recursive: true })

export const db = new DatabaseSync(dbPath)
db.exec('PRAGMA journal_mode = WAL;')
db.exec('PRAGMA foreign_keys = ON;')

const schemaSql = readFileSync(join(serverRoot, 'schema.sql'), 'utf8')
db.exec(schemaSql)

/** Execute a callback inside an atomic SQLite transaction. */
export function withTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}

function seedIfEmpty() {
  const row = db.prepare('SELECT COUNT(*) AS count FROM toko').get() as { count: number }
  if (row.count > 0) return

  withTransaction(() => {
    const insertToko = db.prepare(
      'INSERT INTO toko (nama, jenis, telp, aktif) VALUES (?, ?, ?, ?)'
    )
    const tokoSeed = [
      ['CV Tani Makmur', 'Sayur & buah', '0812-3456-7801', 1],
      ['UD Segar Laut', 'Ikan & seafood', '0813-2233-4410', 1],
      ['PT Daging Prima', 'Daging & unggas', '0821-9876-5522', 1],
      ['Toko Bumbu Nusantara', 'Bumbu & rempah', '0857-1122-3344', 1],
      ['Dairy Fresh', 'Susu & telur', '0877-4455-6677', 0],
    ] as const

    const tokoIds = new Map<string, number>()
    for (const [nama, jenis, telp, aktif] of tokoSeed) {
      const info = insertToko.run(nama, jenis, telp, aktif)
      tokoIds.set(nama, Number(info.lastInsertRowid))
    }

    const insertBarang = db.prepare(
      'INSERT INTO barang (nama, jenis, stock, min_stok, satuan) VALUES (?, ?, ?, ?, ?)'
    )
    const linkBarangToko = db.prepare(
      'INSERT INTO barang_dan_toko (id_barang, id_toko, harga_satuan, is_preferred) VALUES (?, ?, ?, ?)'
    )

    const barangSeed = [
      ['Ayam fillet', 'Daging & unggas', 4, 10, 'kg', [['PT Daging Prima', 55000, 1]]],
      ['Udang segar', 'Ikan & seafood', 12, 8, 'kg', [['UD Segar Laut', 90000, 1]]],
      ['Tomat', 'Sayur & buah', 3, 6, 'kg', [['CV Tani Makmur', 18000, 1]]],
      ['Kunyit', 'Bumbu & rempah', 9, 4, 'kg', [['Toko Bumbu Nusantara', 25000, 1]]],
      [
        'Telur',
        'Susu & telur',
        20,
        30,
        'butir',
        [
          ['Dairy Fresh', 2200, 0],
          ['CV Tani Makmur', 2100, 1],
        ],
      ],
    ] as const

    const barangIds = new Map<string, number>()
    for (const [nama, jenis, stock, minStok, satuan, pemasok] of barangSeed) {
      const info = insertBarang.run(nama, jenis, stock, minStok, satuan)
      const barangId = Number(info.lastInsertRowid)
      barangIds.set(nama, barangId)
      for (const [namaToko, hargaSatuan, isPreferred] of pemasok) {
        const tokoId = tokoIds.get(namaToko)
        if (tokoId) linkBarangToko.run(barangId, tokoId, hargaSatuan, isPreferred)
      }
    }

    const today = new Date().toISOString().slice(0, 10)
    const ptDaging = tokoIds.get('PT Daging Prima')!
    const udSegar = tokoIds.get('UD Segar Laut')!

    // Sample active order (status = 'ordered')
    const order1 = db
      .prepare(
        'INSERT INTO pesanan (id_toko, tanggal, status, estimasi_total, catatan) VALUES (?, ?, ?, ?, ?)'
      )
      .run(ptDaging, today, 'ordered', 550000, 'Restock daging harian')
    db.prepare(
      'INSERT INTO list_barang_pesanan (id_pesanan, id_barang, id_toko, jumlah, estimasi_harga_satuan, is_checked) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(Number(order1.lastInsertRowid), barangIds.get('Ayam fillet')!, ptDaging, 10, 55000, 0)

    // Sample completed order + Barang Masuk linked to it
    const order2 = db
      .prepare(
        'INSERT INTO pesanan (id_toko, tanggal, status, estimasi_total, catatan) VALUES (?, ?, ?, ?, ?)'
      )
      .run(udSegar, today, 'completed', 720000, 'Pengiriman pagi')
    const order2Id = Number(order2.lastInsertRowid)
    db.prepare(
      'INSERT INTO list_barang_pesanan (id_pesanan, id_barang, id_toko, jumlah, estimasi_harga_satuan, is_checked) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(order2Id, barangIds.get('Udang segar')!, udSegar, 8, 90000, 1)

    const masuk1 = db
      .prepare(
        'INSERT INTO barang_masuk (id_pesanan, id_toko, tanggal, total_biaya, catatan) VALUES (?, ?, ?, ?, ?)'
      )
      .run(order2Id, udSegar, today, 720000, 'Diterima kondisi segar')
    db.prepare(
      'INSERT INTO list_barang_masuk (id_barang_masuk, id_barang, id_toko, jumlah, harga_dibayar) VALUES (?, ?, ?, ?, ?)'
    ).run(Number(masuk1.lastInsertRowid), barangIds.get('Udang segar')!, udSegar, 8, 90000)

    // Sample daily kitchen session (status = 'open')
    const pakai1 = db
      .prepare('INSERT INTO barang_digunakan (tanggal, status, catatan) VALUES (?, ?, ?)')
      .run(today, 'open', 'Rekonsiliasi dapur hari ini')
    db.prepare(
      'INSERT INTO list_barang_digunakan (id_barang_digunakan, id_barang, carryover_kemarin, diambil_gudang, sisa_akhir_hari, jumlah) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(Number(pakai1.lastInsertRowid), barangIds.get('Tomat')!, 1, 2, 0, 0)

    const insertCek = db.prepare('INSERT INTO checklist_items (teks, selesai) VALUES (?, ?)')
    const cekSeed = [
      ['Cek suhu daging & seafood saat datang', 0],
      ['Cocokkan jumlah barang dengan surat jalan', 1],
      ['Periksa kesegaran sayur & buah', 0],
      ['Cek tanggal kedaluwarsa', 0],
      ['Simpan di chiller / freezer sesuai jenis', 0],
    ] as const
    for (const [teks, selesai] of cekSeed) {
      insertCek.run(teks, selesai)
    }
  })
}

seedIfEmpty()
