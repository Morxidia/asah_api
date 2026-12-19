import assert from 'node:assert/strict'
import jwt from 'jsonwebtoken'
import { PrismaClient } from '@prisma/client'
import { writeFile } from 'node:fs/promises'
const db = new PrismaClient()
const report = [], conversations = []
const prefix = 'conversation-uat-' + Date.now()
let failures = 0
try {
  const [{ name }] = await db.$queryRaw`SELECT current_database() AS name`
  assert.equal(name, 'sultaf_replica')
  const { availableStock } = await import('./src/routes/chatInventory.ts')
  const sample = availableStock([0,1,2,3].map(q => ({nama:'Item'+q,stokTotal:q,stokMinimum:2,satuan:'kg'})),'id')
  assert.equal(sample.next,3)
  assert.doesNotMatch(sample.jawaban,/Item0/)
  assert.match(sample.jawaban,/Item2 — 2 kg \(menipis\)/)
  const baseline = JSON.stringify(await db.bahanBaku.findMany({orderBy:{id:'asc'},select:{id:true,stokTotal:true}}))
  const users = {}
  for (const role of ['KOKI','MANAJEMEN']) users[role] = await db.user.findFirstOrThrow({where:{role,aktif:true}})
  async function turn(role, conversation, message, verify) {
    const conversationId = prefix + '-' + conversation
    if (!conversations.includes(conversationId)) conversations.push(conversationId)
    const r = await fetch('http://127.0.0.1:13010/api/chat', {method:'POST',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+jwt.sign({userId:users[role].id},process.env.JWT_SECRET,{expiresIn:'10m'})},
      body:JSON.stringify({pesan:message,conversationId}),signal:AbortSignal.timeout(45000)})
    const body = await r.json()
    let error
    try {assert.equal(r.status,200);verify(body)} catch(e) {error=e.message;failures++}
    report.push({role,message,status:r.status,action:body.action,outcome:body.outcome,provider:body.routingProvider,answer:body.jawaban,pass:!error,error})
    console.log((error?'FAIL':'PASS')+' '+message+' => '+body.action+' '+String(body.jawaban).slice(0,130))
    return body
  }
  const added = b => assert.equal(b.outcome,'cart_updated')
  await turn('KOKI','en','hi',b=>{assert.equal(b.action,'greeting');assert.match(b.jawaban,/Hi!/)})
  await turn('KOKI','en','I want chicken please',b=>assert.match(b.jawaban,/Which one/))
  await turn('KOKI','en','Daging Ayam',b=>assert.match(b.jawaban,/How much/))
  await turn('KOKI','en','4.5 kg',b=>{added(b);assert.equal(Number(b.cart.items[0].quantity),4.5)})
  await turn('KOKI','en','add 50 g nutmeg please',added)
  await turn('KOKI','en','where should I buy these?',b=>assert.match(b.jawaban,/supplier|toko/i))
  await turn('KOKI','en','okay use your recommendations',added)
  await turn('KOKI','en','remove chicken please',b=>{added(b);assert.equal(b.cart.items.length,1)})
  await turn('KOKI','en',"don't send it yet",b=>{assert.equal(b.outcome,'needs_clarification');assert.doesNotMatch(b.jawaban,/diajukan/)})
  const request = await turn('KOKI','en','send this to Telegram',b=>{assert.equal(b.outcome,'pending_approval');assert.doesNotMatch(b.jawaban,/Pesan terkirim/)})
  const requestId = Number(request.jawaban.match(/#(\d+)/)?.[1])
  if (requestId) {
    await turn('KOKI','en','approve request #'+requestId,b=>assert.equal(b.outcome,'needs_approval'))
    await turn('MANAJEMEN','review','please approve request #'+requestId,b=>{assert.equal(b.outcome,'needs_confirmation');assert.match(b.jawaban,/Halo tim/);assert.match(b.jawaban,/disetujui Manajemen/);assert.match(b.jawaban,/50 g/);assert.doesNotMatch(b.jawaban,/Pesan terkirim/)})
  }
  const actual = await db.bahanBaku.findMany({where:{aktif:true,stokTotal:{gt:0}}})
  const available = b => {assert.equal(b.action,'available');assert.equal(b.jawaban.split('•').length-1,Math.min(8,actual.length))}
  const first = await turn('KOKI','stock','info bahan yang tersedia',available)
  await turn('KOKI','stock','lanjut',b=>{available(b);assert.notEqual(b.jawaban,first.jawaban)})
  await turn('KOKI','stock','lihat semua',b=>{assert.equal(b.jawaban.split('•').length-1,actual.length)
    for(const row of actual)assert.ok(b.jawaban.includes('• '+row.nama+' — '+Number(row.stokTotal).toLocaleString('id-ID')+' '+row.satuan))})
  await turn('MANAJEMEN','stock','which ingredients are in stock?',available)
  await turn('MANAJEMEN','id','cek stok yang aman',b=>assert.equal(b.action,'safe'))
  await turn('MANAJEMEN','id','yang bahaya?',b=>assert.equal(b.action,'low'))
  await turn('MANAJEMEN','id','aku mau ayam nih',b=>assert.match(b.jawaban,/Mau yang mana/))
  await turn('MANAJEMEN','id','daging ayam',b=>assert.match(b.jawaban,/berapa/))
  await turn('MANAJEMEN','id','2 kg',added)
  await turn('MANAJEMEN','id','tambah pala biji 25 g',added)
  await turn('MANAJEMEN','id','ayam gajadi ya',b=>{added(b);assert.equal(b.cart.items.length,1)})
  await turn('MANAJEMEN','mixed','add 2 kg Daging Ayam and 50 g nutmeg',b=>{added(b);assert.equal(b.cart.items.length,2)})
  await turn('KOKI','restock','tambah pala biji 10 g',added)
  await turn('KOKI','restock','stok yang menipis',b=>assert.equal(b.action,'low'))
  await turn('KOKI','restock','gw mo beli cabai merah sama daging ayam',b=>{
    assert.equal(b.outcome,'needs_clarification');assert.match(b.jawaban,/Cabai Merah dan Daging Ayam/)
  })
  await turn('KOKI','restock','cabai 1 kg. daging ayam 2,5 kg',b=>{
    added(b)
    assert.deepEqual(Object.fromEntries(b.cart.items.map(item=>[item.materialName,Number(item.quantity)])),
      {'Pala Biji':10,'Cabai Merah':1,'Daging Ayam':2.5})
    assert.match(b.jawaban,/Cabai Merah: 1 kg/)
    assert.match(b.jawaban,/Daging Ayam: 2,5 kg/)
    assert.doesNotMatch(b.jawaban,/Pala Biji/)
  })
  await turn('KOKI','restock','lihat keranjang',b=>assert.match(b.jawaban,/Pala Biji: 10 g/))
  await turn('KOKI','invalid','cabai merah 1 kg. daging ayam -2,5 kg',b=>assert.equal(b.outcome,'needs_clarification'))
  await turn('KOKI','invalid','lihat keranjang',b=>assert.equal(b.cart.items.length,0))
  await turn('MANAJEMEN','mixed','can you check stock?',b=>assert.equal(b.action,'stock'))
  await turn('MANAJEMEN','mixed','which ones are still safe?',b=>assert.equal(b.action,'safe'))
  await turn('MANAJEMEN','isolated','show my cart',b=>assert.equal(b.cart.items.length,0))
  assert.equal(JSON.stringify(await db.bahanBaku.findMany({orderBy:{id:'asc'},select:{id:true,stokTotal:true}})),baseline)
  console.log('Stock unchanged; no execute/send endpoint called by this test.')
} finally {
  await writeFile('/tmp/chat-conversation-results.json',JSON.stringify({failures,tests:report},null,2))
  await db.chatPurchaseRequest.deleteMany({where:{conversationId:{in:conversations}}})
  await db.chatCart.deleteMany({where:{conversationId:{in:conversations}}})
  await db.$disconnect()
}
if(failures)process.exitCode=1
