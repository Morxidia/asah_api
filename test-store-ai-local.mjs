// Explicit opt-in integration test against the local Docker replica only.
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import jwt from 'jsonwebtoken'
import { PrismaClient } from '@prisma/client'
const db = new PrismaClient()
const base = 'http://127.0.0.1:13010'
const fields = ['created_at','id','jenis','nama','status','telp']
let createdId
const results = []
const ok = value => { results.push(value); console.log('PASS '+value) }
try {
  const [{ name }] = await db.$queryRaw`SELECT current_database() AS name`
  assert.equal(name, 'sultaf_replica', 'This test is only for the local replica')
  const manager = await db.user.findFirstOrThrow({ where: { role: 'MANAJEMEN', aktif: true } })
  const chef = await db.user.findFirstOrThrow({ where: { role: 'KOKI', aktif: true } })
  const auth = user => ({ Authorization: 'Bearer '+jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: '5m' }) })
  const headers = auth(manager)
  async function request(path, method='GET', body, h=headers) {
    const r = await fetch(base+path, { method, headers: { ...h, 'Content-Type':'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(45000) })
    return { status: r.status, body: await r.json() }
  }
  const columns = await db.$queryRaw`SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='Toko'`
  assert.deepEqual(columns.map(x=>x.column_name).sort(), fields)
  const rows = await request('/api/toko')
  assert.equal(rows.status, 200); assert.equal(rows.body.length,44)
  assert.equal(rows.body.filter(x=>x.status).length,19)
  for (const row of rows.body) assert.deepEqual(Object.keys(row).sort(), fields)
  const profiles = await db.tokoAI.count(), reviews = await db.ulasanToko.count()
  assert.equal(profiles,44); assert.equal(reviews,59)
  ok('schema/data preserved: Toko=44 (19 active), TokoAI=44, UlasanToko=59; six FE fields')
  assert.equal((await request('/api/toko','GET',undefined,{})).status,401)
  for (const h of [{}, headers, {'X-API-Key':'wrong'}]) assert.equal((await request('/api/ai/toko','GET',undefined,h)).status,401)
  const aiHeaders={'X-API-Key':process.env.AI_SUPPLIER_API_KEY}
  const ai=await request('/api/ai/toko?limit=100','GET',undefined,aiHeaders)
  assert.equal(ai.body.items.length,44)
  const detail=await request('/api/ai/toko/publik/JOG-03','GET',undefined,aiHeaders)
  assert.equal(detail.body.ratingPublik,null); assert.deepEqual(detail.body.produkBukti,['kambing hidup'])
  assert.equal(detail.body.status,false)
  assert.equal((await request('/api/ai/toko/'+detail.body.tokoId,'GET',undefined,aiHeaders)).body.publicId,'JOG-03')
  ok('AI static key only; profiles linked by tokoId; nullable rating and public candidate status preserved')
  const payload={nama:'__LOCAL_STORE_AI_'+Date.now(),jenis:'SUPPLIER_UJI',telp:'081234567890',status:false}
  assert.equal((await request('/api/toko','POST',{...payload,status:1})).status,400)
  assert.equal((await request('/api/toko','POST',payload,auth(chef))).status,403)
  const created=await request('/api/toko','POST',payload)
  assert.equal(created.status,201); createdId=created.body.id
  assert.deepEqual(Object.keys(created.body).sort(),fields)
  const material=await db.bahanBaku.findFirstOrThrow({where:{aktif:true}})
  assert.equal((await request('/api/toko/'+createdId+'/barang','POST',{id_barang:material.id})).status,404)
  const updated=await request('/api/toko/'+createdId,'PUT',{status:true})
  assert.equal(updated.status,200); assert.equal(updated.body.status,true); assert.equal(updated.body.jenis,payload.jenis)
  assert.equal((await request('/api/toko/'+createdId+'/barang','POST',{id_barang:material.id})).status,201)
  const duplicate=await request('/api/toko','POST',payload)
  assert.equal(duplicate.status,409)
  await request('/api/toko/'+createdId,'PUT',{status:false})
  const barang=await request('/api/barang')
  const activeIds=new Set(rows.body.filter(x=>x.status).map(x=>x.id))
  for (const b of barang.body) for(const t of b.toko) assert.ok(activeIds.has(t.id))
  ok('CRUD/roles: strict boolean, partial update, unique names, inactive supplier blocked and hidden from material selectors')
  for(const path of ['/api/pesanan','/api/barang-masuk']) assert.equal((await request(path)).status,200)
  const link=await db.bahanToko.findFirst({where:{Toko:{status:true}}})
  if(link) assert.equal((await request(`/api/barang/${link.bahanId}/toko/${link.tokoId}/harga`)).status,200)
  ok('latest FS routes: order status, receiving per item, material-supplier price endpoint')
  const conversationId='store-ai-test-'+Date.now()
  const safe=await request('/api/chat','POST',{pesan:'stok yang masih aman',conversationId})
  const low=await request('/api/chat','POST',{pesan:'yang bahaya',conversationId})
  assert.equal(safe.status,200);assert.equal(low.status,200)
  assert.equal(safe.body.action,'safe');assert.equal(low.body.action,'low')
  ok('stock chat context retained: safe -> dangerous follow-up')
  await writeFile('/tmp/store-ai-local-result.json',JSON.stringify({results,counts:{stores:44,active:19,ai:profiles,reviews},feExample:rows.body[0],aiExample:detail.body},null,2))
} finally {
  if(createdId){await db.bahanToko.deleteMany({where:{tokoId:createdId}});await db.toko.delete({where:{id:createdId}})}
  await db.$disconnect()
}
