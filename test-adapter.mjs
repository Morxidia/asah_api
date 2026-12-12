import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Readable } from 'node:stream'
import ts from 'typescript'

await mkdir('.local_data', { recursive: true })
const folder = await mkdtemp(resolve('.local_data/test-'))
await mkdir(join(folder, 'routes'))
for (const name of ['http', 'routes/chat', 'routes/chatAe', 'routes/supplierDirectory']) {
  const text = await readFile('src/' + name + '.ts', 'utf8')
  const compiled = ts.transpileModule(text, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText.replaceAll(".ts'", ".mjs'")
  await writeFile(join(folder, name + '.mjs'), compiled)
}
await writeFile(join(folder, 'prisma.mjs'), 'export const prisma = globalThis.testPrisma')
globalThis.testPrisma = {
  toko: { findMany: async () => globalThis.publicStores || [] },
  bahanBaku: { findMany: async () => [
    { id: 1, nama: 'Daging Kambing', stokTotal: 5, stokMinimum: 2, satuan: 'kg',
      BahanToko: [{ Toko: { nama: 'Supplier A' } }] },
    { id: 2, nama: 'Kapulaga', stokTotal: 0, stokMinimum: 1, satuan: 'kg', BahanToko: [] },
  ] },
}
process.env.GENAI_SERVICE_URL = 'http://ae.test'
process.env.GENAI_SERVICE_TOKEN = 'test-only'
process.env.GENAI_CONTEXT_DIR = join(folder, 'contexts')
const { handleChat } = await import(pathToFileURL(join(folder, 'routes/chat.mjs')))
const { materialUuid } = await import(pathToFileURL(join(folder, 'routes/chatAe.mjs')))
let action = 'stock'
let parameter = 'daging kambing'
let broken = false
let unavailable = false
let lastHistory
globalThis.fetch = async (url, options) => {
  if (unavailable) throw new Error('Offline')
  assert.equal(options.headers['X-Service-Token'], 'test-only')
  assert.match(url, /request_id=[a-f0-9-]+/)
  const body = JSON.parse(options.body)
  if (url.includes('assistant/interpret')) {
    lastHistory = body.recent_requests
    return Response.json({ action, message: parameter })
  }
  if (url.includes('supplier/grounded')) {
    assert.equal(body.candidates[0].public_id, 'JOG-01')
    return Response.json({ selected_ids: ['JOG-99'], generation_mode: 'deepseek' })
  }
  assert.ok(url.includes('procurement/generate'))
  assert.equal(body.catalog[0].id_bahan, materialUuid(1))
  return Response.json({ outcome: 'draft_ready', assistant_message: 'Draft siap ditinjau',
    draft_items: [{ id_bahan: broken ? materialUuid(99) : materialUuid(1), quantity: 2 }] })
}
async function chat(message, user = 1, conversationId = 'case') {
  const req = Readable.from([Buffer.from(JSON.stringify({ pesan: message, conversationId }))])
  const res = {
    headers: {}, setHeader(k, v) { this.headers[k] = v },
    writeHead(code) { this.status = code }, end(body) { this.data = JSON.parse(body) },
  }
  await handleChat('POST', ['chat'], req, res, user)
  return res
}
let result = await chat('Cek stok daging kambing')
assert.equal(result.status, 200)
assert.match(result.data.jawaban, /Daging Kambing: 5 kg/)
assert.equal(result.headers['X-Request-ID'], result.data.requestId)
await chat('Yang tadi sisanya berapa?')
assert.deepEqual(lastHistory, ['Cek stok daging kambing'])
await chat('cek bahan', 2)
assert.deepEqual(lastHistory, [])
action = 'empty'; parameter = ''
result = await chat('Apa yang habis?')
assert.match(result.data.jawaban, /Kapulaga: 0 kg/)
assert.doesNotMatch(result.data.jawaban, /Daging/)
action = 'supplier'; parameter = 'daging kambing'
assert.match((await chat('supplier kambing')).data.jawaban, /Supplier A/)
globalThis.publicStores = [{
  publicId: 'JOG-01', nama: 'Toko publik', profilPublik: { produk_bukti: 'daging kambing' },
  ratingPublik: '4.6', jumlahPenilaian: 10, tanggalAkses: new Date('2026-12-10'),
  linkToko: 'https://example.org/profile', urlRating: 'https://example.org/rating',
  nlpRingkasan: { annotationCount: 2, aspectCounts: { kualitas: 2 } },
  llmRingkasan: { strengths: ['kualitas'], cautions: ['pelayanan'] },
}]
result = await chat('supplier kambing')
assert.match(result.data.jawaban, /4.6\/5/)
assert.match(result.data.jawaban, /https:\/\/example.org\/rating/)
assert.match(result.data.jawaban, /Catatan negatif teranotasi: pelayanan/)
assert.doesNotMatch(result.data.jawaban, /JOG-99/)
action = 'draft'; parameter = 'Beli 2 kg Daging Kambing'
result = await chat(parameter)
assert.equal(result.data.draft.draft_items[0].bahanId, 1)
broken = true
assert.equal((await chat(parameter)).status, 503)
unavailable = true
assert.equal((await chat('cek stok')).status, 503)
unavailable = false; broken = false; action = 'stock'
await assert.rejects(chat('cek', 1, '../escape'))
await assert.rejects(chat('a'.repeat(1001)))
console.log('PASS stock, context continuity, user isolation, zero stock, supplier, draft mapping, invalid ID, outage, validation')
