// Current Express adapter modules; the pre-Express handleChat harness is obsolete.
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'
const folder = await mkdtemp(join(tmpdir(), 'sultaf-adapter-'))
await mkdir(join(folder, 'routes'))
for (const name of ['routes/chatAe', 'routes/supplierDirectory']) {
  const source = await readFile('src/' + name + '.ts', 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText.replaceAll(".ts'", ".mjs'")
  await writeFile(join(folder, name + '.mjs'), code)
}
const store = { id: 1, tokoId: 4, publicId: 'JOG-01', toko: { nama: 'Toko publik', status: false },
  profilPublik: { produk_bukti: 'daging kambing' }, ratingPublik: '4.6', jumlahPenilaian: 10,
  tanggalAkses: new Date('2026-12-10'), linkToko: 'https://example.org/profile', urlRating: 'https://example.org/rating',
  llmRingkasan: { strengths: ['kualitas'], cautions: ['pengiriman'] }, nlpRingkasan: { aspectCounts: { kualitas: 2 } } }
globalThis.testPrisma = { tokoAI: { findMany: async () => [store] },
  bahanToko: { findFirst: async args => { assert.equal(args.where.Toko.status, true); return { Toko: { id: 1, nama: 'Supplier aktif' } } } } }
await writeFile(join(folder, 'prisma.mjs'), 'export const prisma = globalThis.testPrisma')
process.env.GENAI_CONTEXT_DIR = join(folder, 'context')
process.env.GENAI_SERVICE_URL = 'http://ae.test'
process.env.GENAI_SERVICE_TOKEN = 'test-only'
const { withConversation, interpret, callAe, materialUuid, RoutingUnavailableError } = await import(pathToFileURL(join(folder, 'routes/chatAe.mjs')))
const { publicCandidates, recommendCartSupplier } = await import(pathToFileURL(join(folder, 'routes/supplierDirectory.mjs')))
const signal = new AbortController().signal
let mode = 'valid', calls = 0
globalThis.fetch = async (url, options) => {
  calls++
  assert.equal(options.headers['X-Service-Token'], 'test-only')
  const body = JSON.parse(options.body)
  if (mode === 'offline') throw new Error('Offline')
  if (url.includes('supplier/grounded')) {
    assert.equal(body.candidates[0].public_id, 'JOG-01')
    assert.equal(body.candidates[0].nlp_aspects.kualitas, 2)
    return Response.json({ selected_ids: ['JOG-FAKE'] })
  }
  if (mode === 'array') return Response.json([])
  if (mode === 'bad') return Response.json({ action: 'invented', message: 'bad' })
  assert.deepEqual(body.recent_requests, ['cek stok'])
  assert.equal(body.previous_action, 'supplier')
  assert.equal(body.has_supplier_offer, true)
  return Response.json({ action: 'cart_apply_supplier_offer', message: 'sesuai saran' })
}
await withConversation(1, 'case', async c => { c.messages = ['cek stok']; c.previousAction = 'supplier'; c.supplierOffer = { version: 1, choices: [{ itemId: 1, supplierId: 1 }], expiresAt: Date.now()+60000 } })
await withConversation(1, 'case', async c => {
  const decision = await interpret('sesuai saran', c, 'test-request', signal)
  assert.equal(decision.action, 'cart_apply_supplier_offer')
})
await withConversation(2, 'case', async c => assert.deepEqual(c.messages, []))
mode = 'bad'; calls = 0
await assert.rejects(interpret('x', { messages: [] }, 'test', signal), RoutingUnavailableError)
assert.equal(calls, 2)
mode = 'array'; await assert.rejects(callAe('test', {}, 'test', signal), /invalid/)
mode = 'valid'
const sourced = await publicCandidates('kambing', 'test', signal)
assert.match(sourced, /4,6\/5/); assert.match(sourced, /https:\/\/example.org\/rating/)
assert.match(sourced, /pengiriman/); assert.doesNotMatch(sourced, /JOG-FAKE/)
assert.equal(await publicCandidates('kambing', 'test', signal, true), null)
assert.equal((await recommendCartSupplier('kambing', 1, 'test', signal)).supplierId, 1)
mode = 'offline'
assert.match(await publicCandidates('kambing', 'test', signal), /Toko publik/)
assert.equal(materialUuid(1), materialUuid(1)); assert.notEqual(materialUuid(1), materialUuid(2))
console.log('PASS adapter: context continuity/isolation, supplier acceptance action, malformed responses, retry, grounded NLP evidence, invented-ID rejection, offline fallback, active suppliers.')
