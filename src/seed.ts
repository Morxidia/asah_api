import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { migrate, openDb } from './migrate.ts'

const stores = [
  ['Pasar Induk Kramat Jati', 'Jakarta Timur'],
  ['PT Daging Prima', 'Jakarta Selatan'],
  ['Toko Sembako Jaya', 'Depok'],
] as const

const ingredients = [
  ['Ayam Fillet', 'Protein', 'g', 3500, 5000],
  ['Beras Pandan Wangi', 'Dry Goods', 'g', 25000, 10000],
  ['Minyak Goreng', 'Oil & Fat', 'ml', 4000, 5000],
  ['Telur Ayam', 'Protein', 'pcs', 24, 30],
  ['Bawang Merah', 'Produce', 'g', 4500, 2000],
] as const

const prices = [
  ['Ayam Fillet', 'PT Daging Prima', 55, 1],
  ['Ayam Fillet', 'Pasar Induk Kramat Jati', 58, 0],
  ['Beras Pandan Wangi', 'Toko Sembako Jaya', 16, 1],
  ['Minyak Goreng', 'Toko Sembako Jaya', 18, 1],
  ['Telur Ayam', 'Toko Sembako Jaya', 2200, 1],
  ['Bawang Merah', 'Pasar Induk Kramat Jati', 40, 1],
] as const

export function seed(db: DatabaseSync) {
  const existing = db.prepare('SELECT COUNT(*) AS n FROM store').get() as { n: number }
  if (existing.n > 0) return false

  db.exec('BEGIN IMMEDIATE')
  try {
    const insertStore = db.prepare('INSERT INTO store (name, location) VALUES (?, ?)')
    const storeIds = new Map<string, number>()
    for (const [name, location] of stores) {
      const info = insertStore.run(name, location)
      storeIds.set(name, Number(info.lastInsertRowid))
    }

    const insertIng = db.prepare(
      'INSERT INTO ingredients (name, category, unit, stock, alert_threshold) VALUES (?, ?, ?, ?, ?)'
    )
    const ingIds = new Map<string, number>()
    for (const [name, category, unit, stock, threshold] of ingredients) {
      const info = insertIng.run(name, category, unit, stock, threshold)
      ingIds.set(name, Number(info.lastInsertRowid))
    }

    const insertPrice = db.prepare(
      'INSERT INTO ingredients_prices (ingredient_id, store_id, unit_price, is_preferred) VALUES (?, ?, ?, ?)'
    )
    for (const [ingName, storeName, unitPrice, isPreferred] of prices) {
      insertPrice.run(ingIds.get(ingName)!, storeIds.get(storeName)!, unitPrice, isPreferred)
    }

    db.exec('COMMIT')
    return true
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const db = openDb()
  migrate(db)
  seed(db)

  const storeCount = (db.prepare('SELECT COUNT(*) AS n FROM store').get() as { n: number }).n
  const ingCount = (db.prepare('SELECT COUNT(*) AS n FROM ingredients').get() as { n: number }).n
  const priceCount = (db.prepare('SELECT COUNT(*) AS n FROM ingredients_prices').get() as { n: number }).n
  assert.equal(storeCount, 3)
  assert.equal(ingCount, 5)
  assert.equal(priceCount, 6)

  db.close()
  console.log(`Seeded ${storeCount} stores, ${ingCount} ingredients, ${priceCount} prices.`)
}
