import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const defaultDbPath = join(here, '..', 'data', 'inventory.db')
const migrationPath = join(here, '..', 'migrations', '001_init.sql')

export function openDb(dbPath = process.env.INVENTORY_DB_PATH ?? defaultDbPath): DatabaseSync {
  mkdirSync(dirname(dbPath), { recursive: true })
  const db = new DatabaseSync(dbPath)
  db.exec('PRAGMA journal_mode = WAL;')
  db.exec('PRAGMA foreign_keys = ON;')
  return db
}

export function migrate(db: DatabaseSync) {
  const sql = readFileSync(migrationPath, 'utf8')
  db.exec(sql)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const db = openDb()
  migrate(db)
  db.close()
  console.log('Migration 001_init.sql applied.')
}
