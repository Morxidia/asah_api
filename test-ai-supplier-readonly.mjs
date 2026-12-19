// Checks both Express contracts on the Docker replica without importing fixtures or changing records.
import assert from 'node:assert/strict'
import { PrismaClient } from '@prisma/client'
import jwt from 'jsonwebtoken'

const db = new PrismaClient()
try {
  const target = new URL(process.env.DATABASE_URL)
  assert.equal(target.hostname, 'sultaf-vps-local-pg')
  assert.equal(target.pathname, '/sultaf_replica')
  const user = await db.user.findFirstOrThrow({where:{role:'MANAJEMEN',aktif:true},select:{id:true}})
  const auth = {Authorization:'Bearer '+jwt.sign({userId:user.id},process.env.JWT_SECRET,{expiresIn:'5m'})}
  const ai = {'X-API-Key':process.env.AI_SUPPLIER_API_KEY}
  const request = (path, headers, body) => fetch('http://127.0.0.1:13010'+path, {
    method: body ? 'POST' : 'GET',
    headers: {...headers,'Content-Type':'application/json'},
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  })
  const material = await db.bahanBaku.findFirstOrThrow({where:{nama:'Daging Kambing',aktif:true}})
  const path = '/api/ai/toko/rekomendasi?bahanId='+material.id
  assert.equal((await request(path, auth)).status, 401)
  assert.equal((await request('/api/toko', ai)).status, 401)
  assert.equal((await request(path+'&limit=11', ai)).status, 400)
  assert.equal((await request('/api/ai/toko/rekomendasi?bahanId=2147483647', ai)).status, 404)
  const fs = await request('/api/toko', auth)
  assert.equal(fs.status, 200)
  const shops = await fs.json()
  assert.deepEqual(Object.keys(shops[0]).sort(), ['alamat','created_at','id','jenis','nama','status','telp'])
  const recommendations = await request(path+'&limit=2', ai)
  assert.equal(recommendations.status, 200)
  const result = await recommendations.json()
  assert.equal(result.items.length, 2)
  for (const item of result.items) {
    const link = await db.bahanToko.findFirst({
      where: {bahanId:material.id,tokoId:item.supplierId},
      include: {Toko:{include:{ai:true}}},
    })
    assert.ok(link?.Toko.status)
    assert.ok(['OPERATIONAL','DS_DEMO'].includes(link.Toko.ai.statusVerifikasi))
  }
  console.log('PASS FS contract, AI auth, lookup validation and linked supplier eligibility')

  const conversationId = 'supplier-readonly-'+Date.now()
  for (const message of ['cari supplier daging kambing','yang terbaik?','cari supplier daging unta']) {
    const response = await request('/api/chat', auth, {pesan:message,conversationId})
    assert.equal(response.status, 200)
    const reply = await response.json()
    assert.equal(reply.action, 'supplier')
    if (message.includes('unta')) {
      assert.match(reply.jawaban, /daging unta.+belum bisa dicocokkan|Belum ada supplier operasional.*daging unta/i)
      assert.doesNotMatch(reply.jawaban, /Supplier Daging Segar Sleman/)
    } else {
      assert.match(reply.jawaban, /Daging Kambing.*Supplier Daging Segar Sleman/)
      assert.doesNotMatch(reply.jawaban, /Kandidat dari direktori/)
    }
    console.log('PASS', message, '=>', reply.jawaban.split('\n')[0])
  }
} finally {
  await db.$disconnect()
}
