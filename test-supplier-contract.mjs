import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import express from 'express'
import ts from 'typescript'

const folder = await mkdtemp(join(tmpdir(), 'sultaf-toko-'))
await mkdir(join(folder, 'routes'))
const row = { id: 1, nama: 'Toko uji', jenis: 'SUPPLIER', telp: '', status: true, created_at: '2026-12-18T00:00:00.000Z',
  ai: { alamat: 'Alamat uji' }, profilPublik: { internal: true }, llmRingkasan: { internal: true } }
const select = { id: true, nama: true, jenis: true, telp: true, status: true, created_at: true,
  ai: { select: { alamat: true } } }
const responseFields = ['id', 'nama', 'jenis', 'telp', 'status', 'created_at', 'alamat']
const present = args => {
  assert.deepEqual(args.select, select)
  return Object.fromEntries(Object.keys(args.select).map(k => [k, row[k]]))
}
globalThis.supplierContractPrisma = { toko: {
  findMany: async args => { assert.equal(args.where, undefined); return [present(args)] },
  create: async args => { assert.equal(args.data.jenis, 'SUPPLIER'); return present(args) },
  findFirst: async args => { assert.deepEqual(args.where, { id: 1 }); return row },
  update: async args => present(args),
} }
for (const name of ['routes/toko', 'http']) {
  const source = await readFile('src/' + name + '.ts', 'utf8')
  let code = ts.transpileModule(source, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022,
  } }).outputText.replaceAll(".ts'", ".mjs'")
  // Resolve packages from this checkout even though the test folder is temporary.
  for (const pkg of ['express', 'joi']) code = code.replace(new RegExp("from '" + pkg + "'", 'g'), `from '${import.meta.resolve(pkg)}'`)
  await writeFile(join(folder, name + '.mjs'), code)
}
await writeFile(join(folder, 'prisma.mjs'), 'export const prisma = globalThis.supplierContractPrisma')
await writeFile(join(folder, 'auth.mjs'), 'export const requireAuth=(q,s,n)=>n(); export const allowRoles=()=>requireAuth')
const { tokoRouter } = await import(pathToFileURL(join(folder, 'routes/toko.mjs')))
const app = express()
app.use(express.json())
app.use('/api/toko', tokoRouter)
const server = app.listen(0, '127.0.0.1')
await new Promise(resolve => server.once('listening', resolve))
try {
  const url = `http://127.0.0.1:${server.address().port}/api/toko`
  for (const [method, path, status] of [['GET', '', 200], ['POST', '', 201], ['PUT', '/1', 200]]) {
    const response = await fetch(url + path, { method, headers: { 'Content-Type': 'application/json' },
      ...(method === 'GET' ? {} : { body: JSON.stringify({ nama: row.nama, jenis: row.jenis }) }) })
    assert.equal(response.status, status)
    const payload = await response.json()
    assert.deepEqual(Object.keys(method === 'GET' ? payload[0] : payload).sort(), responseFields.sort())
  }
  const defaultJenisResponse = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nama: row.nama }) })
  assert.equal(defaultJenisResponse.status, 201)
  assert.equal((await defaultJenisResponse.json()).jenis, 'SUPPLIER')
  assert.equal((await fetch(url + '/kandidat-publik')).status, 404)
  console.log('PASS: GET/POST/PUT toko expose only FE fields; POST defaults jenis to SUPPLIER; public directory route is absent.')
} finally { server.close() }
