import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import express from 'express'
import ts from 'typescript'

const folder = await mkdtemp(join(tmpdir(), 'sultaf-toko-'))
await mkdir(join(folder, 'routes'))
const row = { id: 1, nama: 'Toko uji', jenis: 'PASAR', telp: '', status: true, created_at: '2026-12-18T00:00:00.000Z',
  ai: null,
  profilPublik: { internal: true }, llmRingkasan: { internal: true } }
const select = { id: true, nama: true, jenis: true, telp: true, status: true, created_at: true, ai: { select: { alamat: true } } }
const fields = ['alamat', 'created_at', 'id', 'jenis', 'nama', 'status', 'telp']
const rows = [row]
const present = (args, stored) => {
  assert.deepEqual(args.select, select)
  return Object.fromEntries(Object.keys(args.select).map(k => [k, stored[k]]))
}
globalThis.supplierContractPrisma = { toko: {
  findMany: async args => { assert.equal(args.where, undefined); return rows.map(stored => present(args, stored)) },
  create: async args => {
    const created = { id: rows.length + 1, created_at: row.created_at, ai: null, ...args.data }
    rows.push(created)
    return present(args, created)
  },
  findFirst: async args => rows.find(stored => stored.id === args.where.id),
  update: async args => present(args, Object.assign(rows.find(stored => stored.id === args.where.id),args.data)),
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
const { sendError } = await import(pathToFileURL(join(folder, 'http.mjs')))
const app = express()
app.use(express.json())
app.use('/api/toko', tokoRouter)
const webRoot = process.env.SULTAF_TOKO_TEST_WEB_ROOT
if (webRoot) {
  app.get('/api/auth/me', (_req, res) => res.json({
    user: { id: 1, nama: 'Manajemen Uji', username: 'manajemen.fixture', role: 'MANAJEMEN' },
  }))
  for (const path of ['/api/barang', '/api/pesanan', '/api/barang-masuk', '/api/barang-digunakan', '/api/checklist']) {
    app.get(path, (_req, res) => res.json([]))
  }
  app.use(express.static(webRoot))
}
app.use((error, _req, res, _next) => sendError(res, error))
const server = app.listen(webRoot ? 13010 : 0, webRoot ? '0.0.0.0' : '127.0.0.1')
await new Promise(resolve => server.once('listening', resolve))
if (webRoot) {
  console.log('Supplier contract browser fixture ready; storage is in memory.')
} else try {
  const url = `http://127.0.0.1:${server.address().port}/api/toko`
  const send = async (method, path = '', body) => {
    const res = await fetch(url + path, { method, headers:{'Content-Type':'application/json'},
      ...(body === undefined ? {} : {body:JSON.stringify(body)}) })
    return {status:res.status, body:await res.json()}
  }
  const legacy = await send('POST', '', {nama:'Toko dari form lama',alamat:'Alamat opsional',linkToko:'0812345678'})
  assert.equal(legacy.status, 201)
  assert.equal(legacy.body.jenis, 'SUPPLIER')
  assert.equal(legacy.body.telp, '')
  assert.equal(legacy.body.alamat, null)
  assert.deepEqual(Object.keys(legacy.body).sort(), fields)
  const explicit = await send('POST', '', {nama:'Pasar eksplisit',jenis:' PASAR ',telp:'0812345678',status:false})
  assert.equal(explicit.status, 201)
  assert.equal(explicit.body.jenis, 'PASAR')
  assert.equal(explicit.body.status, false)
  for (const bad of [{jenis:'SUPPLIER'},{nama:'Blank',jenis:''},{nama:'Null',jenis:null},{nama:'Status',status:1}]) {
    assert.equal((await send('POST', '', bad)).status, 400)
  }
  const update = await send('PUT', '/1', {nama:'Nama baru'})
  assert.equal(update.status, 200)
  assert.equal(update.body.jenis, 'PASAR')
  const list = await send('GET')
  assert.equal(list.status, 200)
  for (const store of list.body) assert.deepEqual(Object.keys(store).sort(), fields)
  assert.equal((await fetch(url + '/kandidat-publik')).status, 404)
  console.log('PASS legacy POST default, explicit type and status, invalid inputs, partial PUT and FE response. No database connection.')
} finally { server.close() }
