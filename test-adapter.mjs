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
  bahanToko: { findMany: async args => {
    assert.equal(args.where.Toko.status, true)
    assert.equal(args.where.BahanBaku.aktif, true)
    assert.deepEqual(args.where.Toko.ai.is.statusVerifikasi.in, ['OPERATIONAL'])
    return [
      { harga: 2000, Toko: { id: 2, nama: 'Toko dengan rating tanpa sumber', ai: {
        statusVerifikasi:'OPERATIONAL', ratingPublik:5, jumlahPenilaian:50, urlRating:null, tanggalAkses:null } } },
      { harga: 1000, Toko: { id: 1, nama: 'Supplier aktif', ai: {
        statusVerifikasi:'OPERATIONAL', ratingPublik:4.2, jumlahPenilaian:12, urlRating:'https://example.org/rating', tanggalAkses:null } } },
    ]
  } } }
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
  if (mode === 'array') return Response.json([])
  if (mode === 'bad') return Response.json({ action: 'invented', message: 'bad' })
  for (const field of ['conversation_turns', 'cart_context', 'pending_materials', 'reply_language']) {
    assert.equal(Object.hasOwn(body, field), mode === 'extended')
  }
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
process.env.GENAI_INTERPRET_CONTEXT_V2 = '1'
mode = 'extended'
await withConversation(1, 'case', async c => {
  const decision = await interpret('sesuai saran', c, 'test-request', signal)
  assert.equal(decision.action, 'cart_apply_supplier_offer')
})
delete process.env.GENAI_INTERPRET_CONTEXT_V2
await withConversation(2, 'case', async c => assert.deepEqual(c.messages, []))
mode = 'bad'; calls = 0
await assert.rejects(interpret('x', { messages: [] }, 'test', signal), RoutingUnavailableError)
assert.equal(calls, 2)
mode = 'array'; await assert.rejects(callAe('test', {}, 'test', signal), /invalid/)
mode = 'valid'
const sourced = await publicCandidates('kambing')
assert.match(sourced, /4,6\/5/); assert.match(sourced, /https:\/\/example.org\/rating/)
assert.match(sourced, /pengiriman/); assert.match(sourced, /harga bahan belum tersedia/)
assert.equal(await publicCandidates('telur ayam'), '')
delete process.env.SULTAF_LOCAL_DEMO_DATA
const recommendation = await recommendCartSupplier(1)
assert.equal(recommendation.supplierId, 1)
assert.match(recommendation.label, /4,2\/5 dari 12 penilaian/)
mode = 'offline'
assert.match(await publicCandidates('kambing'), /Toko publik/)
assert.equal(materialUuid(1), materialUuid(1)); assert.notEqual(materialUuid(1), materialUuid(2))
console.log('PASS adapter: context isolation, supplier acceptance, malformed responses, retry, sourced public evidence without provider, active suppliers.')
