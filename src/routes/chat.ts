import { normalizeChatInput, replyLanguage, localizeReply } from './chatLanguage.ts'
import { reviewCommand, submitCart } from './chatRequests.ts'
import { createHash, randomUUID } from 'node:crypto'
import { Router } from 'express'
import Joi from 'joi'
import { allowRoles, requireAuth } from '../auth.ts'
import { availableStock, cartQuantityChanges, groupedPurchase, guidedPurchase, missingBatchQuantity, resumeBatch, splitPurchaseParts, stockQuestion } from './chatInventory.ts'
import { forecastDemoEnabled, getStockForecast } from './stockForecast.ts'
import { operationalSuppliers, publicCandidateDirectory, recommendCartSupplier, supplierLabel } from './supplierDirectory.ts'
import { callAe, interpret, materialUuid, RoutingUnavailableError, withConversation } from './chatAe.ts'
import { addCartBatch, answerCartAction, importRecipeCart, applySupplierOffer, cartSupplierTargets, claimCartTelegram, chatCartRouter, prepareCartTelegram, setCartSupplier, readCart, telegramPreviewText } from './chatCart.ts'
import type { Context } from './chatAe.ts'
import type { AuthUser } from '../auth.ts'
import { Prisma } from '@prisma/client'

import { prisma } from '../prisma.ts'
import { validateBody } from '../http.ts'

// The VPS still uses a Prisma client built before the active-material column.
const activeMaterial = Prisma.dmmf.datamodel.models.find(model => model.name === 'BahanBaku')
  ?.fields.some(field => field.name === 'aktif') ? { aktif: true } : undefined

async function replyFromDatabase(pesan: string): Promise<string> {
  const q = pesan.toLowerCase()

  if (
    q.includes('menipis') ||
    q.includes('kurang') ||
    q.includes('habis') ||
    q.includes('restock')
  ) {
    const bahans = await prisma.bahanBaku.findMany({
      where: activeMaterial,
      select: {
        nama: true,
        stokTotal: true,
        stokMinimum: true,
        satuan: true,
      },
      orderBy: { nama: 'asc' },
    })

    const low = bahans.filter(
      b => Number(b.stokTotal) <= Number(b.stokMinimum)
    )

    if (low.length === 0) {
      return 'Semua stok barang saat ini aman di atas batas minimum.'
    }

    const list = low
      .map(b => `${b.nama} (${b.stokTotal}/${b.stokMinimum} ${b.satuan})`)
      .join(', ')

    return `Barang dengan stok menipis saat ini: ${list}. Anda bisa membuat pesanan melalui menu Pesanan.`
  }

  if (q.includes('pesanan') || q.includes('order')) {
    const orders = await prisma.pesananBelanja.findMany({
      where: { status: 'ordered' },
      orderBy: { id: 'desc' },
      include: {
        PesananItem: {
          include: {
            Toko: {
              select: { nama: true },
            },
          },
        },
      },
    })

    if (orders.length === 0) {
      return 'Tidak ada pesanan yang sedang menunggu pengiriman.'
    }

    const list = orders.map(o => {
      const stores = [
        ...new Set(o.PesananItem.map(item => item.Toko.nama)),
      ]

      const storeText = stores.length > 0
        ? ` ke ${stores.join(', ')}`
        : ''

      return `#${o.id}${storeText} (${o.tanggal.toISOString().slice(0, 10)})`
    }).join(', ')

    return `Ada ${orders.length} pesanan menunggu: ${list}.`
  }

  if (q.includes('masuk') || q.includes('terima')) {
    const masuk = await prisma.restock.findMany({
      orderBy: { id: 'desc' },
      take: 3,
      include: {
        RestockItem: {
          include: {
            Toko: { select: { nama: true } },
          },
        },
      },
    })

    if (masuk.length === 0) {
      return 'Belum ada catatan barang masuk.'
    }

    const list = masuk
      .map(m => {
        const stores = [...new Set(m.RestockItem.map(i => i.Toko?.nama).filter(Boolean))]
        const storeText = stores.length ? ` dari ${stores.join(', ')}` : ''
        return `#${m.id}${storeText} (${m.tanggal.toISOString().slice(0, 10)})`
      })
      .join(', ')

    return `Catatan barang masuk terbaru: ${list}.`
  }

  if (
    q.includes('pakai') ||
    q.includes('digunakan') ||
    q.includes('keluar')
  ) {
    const pakai = await prisma.pengambilan.findMany({
      orderBy: { id: 'desc' },
      take: 3,
      include: {
        BahanBaku: {
          select: { nama: true },
        },
      },
    })

    if (pakai.length === 0) {
      return 'Belum ada catatan barang digunakan.'
    }

    const list = pakai
      .map(p => `#${p.id} ${p.BahanBaku.nama} (${p.tanggal.toISOString().slice(0, 10)})`)
      .join(', ')

    return `Catatan pemakaian barang terbaru: ${list}.`
  }

  if (q.includes('toko') || q.includes('supplier')) {
    const tokos = await prisma.toko.findMany({
      where: { status: true },
      orderBy: { nama: 'asc' },
      select: { nama: true },
    })

    if (tokos.length === 0) {
      return 'Belum ada toko/supplier terdaftar.'
    }

    const list = tokos.map(t => t.nama).join(', ')

    return `Toko/supplier terdaftar (${tokos.length}): ${list}.`
  }

  const [bahans, totalMenunggu] = await Promise.all([
    prisma.bahanBaku.findMany({
      where: activeMaterial,
      select: {
        stokTotal: true,
        stokMinimum: true,
      },
    }),
    prisma.pesananBelanja.count({
      where: { status: 'ordered' },
    }),
  ])

  const totalMenipis = bahans.filter(
    b => Number(b.stokTotal) <= Number(b.stokMinimum)
  ).length

  return `Ringkasan dapur saat ini: ${bahans.length} jenis barang (${totalMenipis} menipis), dan ${totalMenunggu} pesanan menunggu. Coba tanya tentang "stok menipis", "pesanan", "barang masuk", "barang digunakan", atau "toko".`
}

const chatSchema = Joi.object<{ pesan: string; conversationId: string }>({
  pesan: Joi.string().trim().min(1).max(1000).required(),
  conversationId: Joi.string().pattern(/^[a-zA-Z0-9_-]{1,80}$/).default('default'),
})

export const chatRouter = Router()
chatRouter.use('/cart', chatCartRouter)

chatRouter.post('/', requireAuth, allowRoles('KOKI', 'MANAJEMEN'), async (req, res) => {
  const { id: userId, role } = res.locals.authUser as AuthUser
  const { pesan: rawMessage, conversationId: conversation } = validateBody(req, chatSchema)
  const pesan = normalizeChatInput(rawMessage)
  const requestId = randomUUID()
  res.setHeader('X-Request-ID', requestId)
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Access-Control-Expose-Headers', 'X-Request-ID')
  const started = Date.now()
  try {
    const result = await withConversation(userId, conversation, async context => {
      context.language = replyLanguage(rawMessage, context.language)
      const currentCart = await readCart(userId, conversation)
      context.cartItems = currentCart?.items.map(i => ({ material:i.materialName, quantity:String(i.quantity), unit:i.unit, supplier:i.supplierName })) ?? []
      const runTurn = async () => {
      if (/^(?:halo|hai|hi|hello|hey|pagi|siang|sore|malam|makasih|terima kasih|thanks|thank you)[.!\s]*$/iu.test(rawMessage)) {
        const thanks = /makasih|terima kasih|thanks|thank you/iu.test(rawMessage)
        return {action:'greeting',jawaban: thanks ? (context.language === 'en' ? 'You’re welcome! Your cart is still here whenever you want to continue.' : 'Sama-sama! Keranjangmu tetap tersimpan kalau mau lanjut belanja.')
          : 'Halo! Saya bisa cek stok aktual, cari supplier, atau bantu buat draft belanja.'}
      }
      if (/\b(?:jangan|belum|ga usah|gak usah|nggak usah|don.t|do not|not)\b.*\b(?:kirim|send)\b/iu.test(rawMessage)) {
        return {action:'clarify',outcome:'needs_clarification',jawaban:context.language === 'en'
          ? 'Okay, I won’t send anything. Would you like to edit or review your cart?'
          : 'Oke, belum saya kirim. Mau ubah atau lihat keranjang dulu?'}
      }
      const incoming = incomingEntryReply(pesan, role)
      if (incoming) {
        return { jawaban: incoming, action: 'incoming', outcome: 'manual_entry_required' }
      }
      const signal = AbortSignal.timeout(22000)
      const reviewed = await reviewCommand(pesan, {id:userId,role}, context, requestId, signal)
      if (reviewed) return reviewed
      const importDraft = async (submit: boolean) => {
        if (!context.recipeDraft?.length) return {action:'draft',outcome:'needs_clarification',
          jawaban:'Belum ada draft resep di percakapan ini. Sebutkan menu dan jumlah porsi.'}
        const imported = context.recipeDraftImported
          ? await answerCartAction(userId,conversation,{action:'cart_show',message:''},pesan)
          : await importRecipeCart(userId,conversation,context.recipeDraft)
        context.recipeDraftImported = true
        if (submit) return {...await submitCart(userId,conversation),cart:imported.cart}
        return imported
      }
      if (/\b(?:keranja+ng|keranjang)\b/iu.test(pesan) && /\b(?:masuk(?:kan|in|an)?|jadikan|tambah(?:kan|in)?)\b/iu.test(pesan)
        && context.recipeDraft?.length) {
        return importDraft(/\b(?:manajemen|manajer|manager)\b/iu.test(pesan))
      }
      if (/\b(?:ajukan|kirim)\b.*\b(?:manajemen|manajer|manager)\b/iu.test(pesan)) {
        return submitCart(userId,conversation)
      }
      if (role === 'KOKI' && /\b(?:kirim|pesan)\b.*\b(?:telegram|tele)\b/iu.test(pesan)) {
        return submitCart(userId,conversation)
      }
      const telegram = await telegramCommand(pesan, context, requestId, signal, userId, conversation, role)
      if (telegram) return telegram
      const hasPortions = /\b\d{1,5}\s*(?:porsi|pax|orang)\b/iu.test(pesan)
      const recipeRequest = /\b(?:masak|draft|draf|belanja|menu|resep)\b/iu.test(pesan)
      if (process.env.SULTAF_LOCAL_DEMO_DATA === '1'
        && (hasPortions || (recipeRequest && /\b(?:masak|resep)\s+/iu.test(pesan)))) {
        const sessionId = createHash('sha256').update(userId + ':' + conversation).digest('hex')
        const demo = await callAe('chat/respond', { message: pesan, session_id: sessionId }, requestId, signal)
        if (typeof demo.answer === 'string') {
          const lines = Array.isArray(demo.draft_display_items) ? demo.draft_display_items.map(item => {
            const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })
            const amount = typeof item.quantity === 'number' ? number.format(item.quantity) + ' ' + item.unit : 'jumlah belum jelas'
            const shop = item.supplier_name ?? 'supplier belum tersedia'
            const price = item.estimated_cost_idr == null ? '' : ' · Rp' + number.format(item.estimated_cost_idr)
            return '• ' + item.name + ': ' + amount + ' — ' + shop + price
          }) : []
          const sources = Array.isArray(demo.sources) ? demo.sources.map(item => item.source_id) : []
          const summary = lines.length ? demo.answer.split('\n\n')[0].replace('sebelum dikirim', 'sebelum dipakai') : demo.answer
          const answer = ['Data simulasi · resep dan penawaran paket Data Science', summary,
            ...(lines.length ? [lines.join('\n')] : []),
            ...(sources.length ? ['Sumber: ' + sources.join(', ')] : []),
          ].join('\n\n')
          context.previousAction = 'draft'
          context.previousAssistantReply = answer.slice(0, 1200)
          if (demo.outcome === 'draft_ready' && Array.isArray(demo.draft_display_items)
            && demo.draft_display_items.every(item => typeof item.name === 'string' && Number.isFinite(item.quantity) && item.quantity > 0)) {
            context.recipeDraft = demo.draft_display_items
            context.recipeDraftImported = false
          } else {
            delete context.recipeDraft
            delete context.recipeDraftImported
          }
          context.lastDraft = undefined
          context.messages = [...context.messages, pesan.slice(0, 500)].slice(-6)
          return { action: 'draft', outcome: demo.outcome, dataLabel: 'synthetic_demo',
            jawaban: answer, sources: demo.sources, generationMode: demo.generation_mode }
        }
      }
      if (/^(?:lihat|cek|tampilkan)\s+(?:isi\s+)?keranjang[.!?]?$/iu.test(pesan)) {
        return answerCartAction(userId, conversation, { action: 'cart_show', message: '' }, pesan)
      }
      const supplierAcceptance = /^(?:(?:oke|ok|iya|ya|sip)[,\s]+)?(?:sesuai|pakai|pilih|ikuti|gunakan)\s+(?:(?:sesuai|semua)\s+)?(?:rekomendasi|saran)(?:mu|\s+(?:mu|lu|kamu|tadi|itu|toko))?(?:\s+(?:aja|saja|ya))?(?:[.!?]|\s*[,;\n]\s*([\s\S]+))?$/iu.exec(pesan)
      const acceptSupplier = async (changes: NonNullable<ReturnType<typeof cartQuantityChanges>> = []) => {
        const offer = context.supplierOffer?.expiresAt && context.supplierOffer.expiresAt > Date.now() ? context.supplierOffer : undefined
        if (!offer) return { action: 'supplier', outcome: 'needs_clarification',
          jawaban: 'Belum ada pilihan toko yang bisa diterapkan. Minta rekomendasi toko untuk keranjang dulu.' }
        const result = await applySupplierOffer(userId, conversation, offer, changes)
        if (result.outcome === 'cart_updated') delete context.supplierOffer
        context.previousAction = result.outcome === 'cart_updated' ? 'cart_update' : 'supplier'
        context.previousAssistantReply = result.jawaban.slice(0, 1200)
        context.messages = [...context.messages, pesan.slice(0, 500)].slice(-6)
        return result
      }
      if (supplierAcceptance?.[1]) {
        const changes = cartQuantityChanges(normalizePurchaseQuantities(supplierAcceptance[1]))
        if (!changes) return { action: 'cart_supplier', outcome: 'needs_clarification',
          jawaban: 'Tulis jumlah akhir tiap bahan, misalnya “Pakai rekomendasi aja, Cabai Merah 500 g, Daging Ayam 2,5 kg”. Keranjang belum berubah.' }
        return acceptSupplier(changes)
      }
      if (supplierAcceptance && (context.supplierOffer || context.previousAction === 'supplier')) return acceptSupplier()
      const supplierSelection = /^(?:pilih|pakai|gunakan)\s+(.+?)\s+untuk\s+(.+?)[.!?]?$/iu.exec(pesan)
      if (supplierSelection) {
        const [, supplier, material] = supplierSelection
        const result = await setCartSupplier(userId, conversation, material, supplier)
        context.previousAction = 'cart_update'
        context.previousAssistantReply = result.jawaban.slice(0, 1200)
        return result
      }
      const acceptsForecastAmounts = /^(?:(?:ya|oke|iya|sip)[, ]+)?(?:sesuai (?:rekomendasi|saran)(?:mu| (?:mu|lu|kamu|tadi))?|pakai (?:jumlah|angka|saran) (?:yang )?(?:tadi|rekomendasi))(?: (?:aja|saja|ya))?[.!]?$/iu.test(pesan)
      if (acceptsForecastAmounts && ['forecast', 'forecast_demo'].includes(context.previousAction ?? '')) {
        context.messages = [...context.messages, pesan.slice(0, 500)].slice(-6)
        return { action: 'clarify', outcome: 'needs_clarification',
          jawaban: 'Untuk belanja, tulis bahan dan jumlah yang kamu pilih. Contoh: “Beli Daging Kambing 2 kg”. Angka demo hanya untuk latihan.' }
      }
      const inventoryList = async (offset = 0, all = false) => {
        const rows = await prisma.bahanBaku.findMany({where:activeMaterial,
          select:{nama:true,stokTotal:true,stokMinimum:true,satuan:true}})
        const page = availableStock(rows,context.language ?? 'id',offset,all)
        context.availabilityOffset = page.next
        context.previousAction = 'available'
        return {action:'available',jawaban:page.jawaban,dataLabel:'caller_context'}
      }
      const query = pesan.trim().replace(/[.!?]+$/u,'').replace(/\s+/gu,' ')
      if (context.previousAction === 'available' && context.availabilityOffset !== undefined) {
        if (/^(?:lanjut|selanjutnya|next|more|show more|sisanya|ada lagi)$/iu.test(query))
          return inventoryList(context.availabilityOffset)
        if (/^(?:lihat semua|tampilkan semua|semua|show all)$/iu.test(query)) return inventoryList(0,true)
      }
      if (/^(?:(?:tolong|please|info|cek|lihat|tampilkan|daftar|apa aja|apa saja|show|list|which|what) )*(?:(?:bahan|barang|stok|stock)(?: baku)?(?: yang)?(?: masih)? (?:tersedia|ada|ready|available)|(?:available|in stock) ingredients|ingredients (?:are )?(?:in stock|available))(?: apa (?:aja|saja)| dong| ya)?$/iu.test(query))
        return inventoryList()
      const removal = /^(?:please |tolong )?(?:remove|hapus) (.+?)(?: from (?:my |the )?cart| dari keranjang)?(?: please| ya)?$/iu.exec(query)
      if (removal && !/\d/u.test(removal[1])) {
        const result = await answerCartAction(userId,conversation,{action:'cart_remove',message:'',cart_item:{material:removal[1]}},pesan)
        context.previousAction = 'cart_remove'
        return result
      }
      const stockStatus = /\b(?:aman|bahaya|kritis|menipis)\b/iu.exec(pesan)
      const stockStatusQuestion = stockStatus && (
        /\b(?:stok|stock|bahan|barang)\b/iu.test(pesan)
        || (/^(?:yang\s+)?(?:masih\s+)?(?:aman|bahaya|kritis|menipis)(?:\s+(?:apa\s+aja|apa\s+saja|mana\s+aja|mana\s+saja|saja))?[.!?]?$/iu.test(pesan)
          && ['safe', 'low', 'stock', 'available'].includes(context.previousAction ?? ''))
      )
      if (stockStatusQuestion) {
        const action = stockStatus[0].toLowerCase() === 'aman' ? 'safe' : 'low'
        const reply = await answerAction({ action, message: '' }, pesan, requestId, signal)
        context.previousAction = action
        context.previousAssistantReply = String(reply.jawaban).slice(0, 1200)
        context.messages = [...context.messages, pesan.slice(0, 500)].slice(-6)
        return { ...reply, action }
      }
      const stock = stockQuestion(pesan)
      if (stock !== null) {
        const reply = await answerAction({ action: 'stock', message: stock }, pesan, requestId, signal)
        context.previousAction = 'stock'
        context.previousAssistantReply = String(reply.jawaban).slice(0, 1200)
        return { ...reply, action: 'stock' }
      }
      const cartText = normalizePurchaseQuantities(pesan)
      const pendingBatch = context.previousAction === 'draft' ? context.pendingBatch : undefined
      const completedBatch = pendingBatch ? resumeBatch(cartText, pendingBatch) : null
      delete context.pendingBatch
      const purchaseMessage = completedBatch ?? cartText
      const pendingMaterials = context.previousAction === 'draft' ? context.pendingPurchase : undefined
      const grouped = await groupedPurchase(purchaseMessage, pendingMaterials)
      if (grouped) {
        if ('pendingMaterials' in grouped) {
          context.pendingPurchase = grouped.pendingMaterials
          context.previousAction = 'draft'
          const names = new Intl.ListFormat(context.language ?? 'id').format(grouped.pendingMaterials)
          return { action: 'draft', outcome: 'needs_clarification', jawaban: context.language === 'en'
            ? 'Got it, ' + names + '. How much of each would you like?'
            : 'Siap, ' + names + '. Berapa jumlah dan satuan tiap bahan?' }
        }
        const resolution = 'parts' in grouped
          ? await interpret(purchaseMessage, context, requestId, signal, grouped.parts).catch(error => {
            if (!(error instanceof RoutingUnavailableError)) throw error
            return null
          }) : null
        const entries = 'entries' in grouped ? grouped.entries
          : 'parts' in grouped && resolution?.action === 'cart_add' && resolution.cart_items?.length === grouped.parts.length
            ? resolution.cart_items.map((item, index) => ({ item, original: grouped.parts[index] }))
            : null
        const missing = !entries && 'parts' in grouped ? await missingBatchQuantity(grouped.parts) : null
        if (missing) context.pendingBatch = missing
        const clarification = missing
          ? 'Mau beli ' + missing.material + ' berapa ' + (missing.unit === 'g' ? 'gram' : missing.unit)
            + '? Bahan lain di daftar tadi sudah saya catat.'
          : 'jawaban' in grouped ? grouped.jawaban
            : 'Belum ada bahan ditambahkan. Sebutkan nama, jumlah, dan satuan untuk setiap bahan.'
        const result = entries ? await addCartBatch(userId, conversation, entries)
          : { jawaban: clarification, action: 'cart_add', outcome: 'needs_clarification' }
        context.previousAction = result.outcome === 'cart_updated' ? 'cart_add' : 'draft'
        context.previousAssistantReply = result.jawaban.slice(0, 1200)
        context.messages = [...context.messages, pesan.slice(0, 500)].slice(-6)
        if (result.outcome === 'cart_updated') delete context.pendingPurchase
        return { ...result, routingProvider: resolution?.routing_provider }
      }
      const guided = await guidedPurchase(cartText, context)
      if (guided) {
        const result = 'jawaban' in guided ? { ...guided, action: 'draft', outcome: 'needs_clarification' }
          : await answerCartAction(userId, conversation, { action: 'cart_add', message: '', cart_item: guided.item }, guided.original)
        if (result.outcome === 'cart_updated') delete context.pendingPurchase
        context.previousAction = result.outcome === 'cart_updated' ? 'cart_add' : 'draft'
        context.previousAssistantReply = result.jawaban.slice(0, 1200)
        context.messages = [...context.messages, pesan.slice(0, 500)].slice(-6)
        return result
      }
      const explicitAdd = /^(?:(?:tolong|mau|saya mau|aku mau)\s+)?(?:beli|tambah|tambahkan|tambahin)\b/iu.test(pesan)
      const invalidAmount = [...cartText.matchAll(/(?<![\d.,])(-?\d+(?:[.,]\d+)?)\s*(?:kg|kilo|gram|ons|g|ml|liter|l|pcs|butir|ikat)\b/giu)]
        .some(match => Number(match[1].replace(',', '.')) <= 0)
      if (explicitAdd && invalidAmount) return { action: 'cart_add', outcome: 'needs_clarification',
        jawaban: 'Jumlah bahan harus lebih dari nol. Berapa jumlah yang mau dibeli?' }
      if (explicitAdd && /\bdaging\s+(?:-?\d|setengah\b)/iu.test(cartText)) {
        return { action: 'cart_add', outcome: 'needs_clarification',
          jawaban: 'Daging jenis apa yang mau dibeli, misalnya kambing, sapi, atau ayam?' }
      }
      const cancellation = /^(.+?)\s+(?:gajadi|ga\s*jadi|gak\s*jadi|nggak\s*jadi|tidak\s+jadi|batal)(?:\s+(?:ya|aja|saja))?[.!]?$/iu.exec(pesan)
      const forecastQuestion = pesan.trim().replace(/\s+/gu, ' ').replace(/[.!?]+$/u, '')
      const predictionRequest = /^(?:(?:kalau|kalo)\s+)?(?:(?:dari|menurut|lihat|liat|tampilkan)\s+)?(?:hasil\s+)?(?:prediksi(?:nya|\s+(?:stok|restock|7\s+hari))?|model(?:nya)?)(?:\s+(?:gimana|bagaimana|dong|ya))?$/iu.test(forecastQuestion)
      const explicitForecast = /^(?:saya mau |aku mau |mau )?(?:restock(?: barang)?|rekomendasi restock|saran restock|(?:lihat |tampilkan )?(?:demo prediksi|simulasi restock))(?: sekarang| dong| ya)?[.!?]?$/iu.test(pesan)
      const asksForDemo = predictionRequest || /\b(?:demo|simulasi)\b/iu.test(pesan)
      const restockFollowUp = ['draft', 'forecast', 'forecast_demo'].includes(context.previousAction ?? '')
        && /^(?:saran|rekomendasi)(?:nya)?(?: apa(?:h)?)?[.!?]?$/iu.test(pesan)
      const supplierFollowUp = /^(?:yang terbaik|(?:rekomendasi )?(?:toko|supplier)(?:nya| nya)?(?: di ?mana)?)(?: ya| dong)?[.!?]?$/iu.test(pesan)
        && ['supplier', 'cart_show', 'cart_add', 'cart_update', 'cart_remove', 'forecast'].includes(context.previousAction ?? '')
      const cartSupplierRequest = /^(?:rekomendasi|cari)\s+(?:toko|supplier)(?:\s+(?:(?:untuk|buat)\s+(?:isi\s+)?keranjang|dong|ya))?[.!?]?$/iu.test(pesan)
      const namedSupplierRequest = /^(?:tolong\s+)?(?:cari(?:kan)?|rekomendasi(?:kan)?)\s+(?:toko|supplier)(?:\s+terbaik)?\s+(?:untuk\s+)?(?:(?:beli|membeli)\s+)?(.+)$/iu.exec(query)?.[1]
      const publicRequest = /^(?:(?:tolong|ada|cari(?:kan)?|lihat|tampilkan|rekomendasi)\s+)*(?:kandidat(?:\s+(?:toko|supplier))?(?:\s+publik)?|direktori publik|public suppliers?)(?:\s+(?:untuk\s+)?(.+))?$/iu.exec(query)
      const publicMaterial = publicRequest?.[1]?.replace(/^(?:lain(?:nya)?|dong|ya)$/iu,'').trim() ?? ''
      const publicView = Boolean(publicRequest || (context.previousAction === 'supplier'
        && context.supplierView === 'public' && /^(?:yang terbaik|mana yang terbaik)$/iu.test(query)))
      const decision = predictionRequest || explicitForecast || restockFollowUp ? { action: 'forecast', message: '' } : publicView ? { action: 'supplier', message: publicMaterial } : supplierFollowUp || cartSupplierRequest ? { action: 'supplier', message: '' }
        : namedSupplierRequest ? { action: 'supplier', message: namedSupplierRequest.trim() }
        : cancellation && (await cartSupplierTargets(userId, conversation)).length
        ? { action: 'cart_remove', message: '', cart_item: { material: cancellation[1] } }
        : await interpret(cartText, context, requestId, signal)
      if (decision.action === 'available') return inventoryList()
      if (decision.action === 'cart_import_recipe') return importDraft(false)
      if (decision.action === 'cart_submit_request') {
        return context.recipeDraft?.length && !context.recipeDraftImported
          ? importDraft(true) : submitCart(userId,conversation)
      }
      if (decision.action === 'cart_apply_supplier_offer') {
        return { ...await acceptSupplier(), routingProvider: decision.routing_provider }
      }
      if (explicitAdd && decision.action === 'cart_update' && decision.cart_item) decision.action = 'cart_add'
      if (explicitAdd && decision.action === 'cart_add' && decision.cart_item && !decision.cart_item.supplier) {
        const supplier = /\s+dari\s+(.+?)(?:\s+(?:ya|dong|aja))?[.!?]*$/iu.exec(pesan)?.[1].trim()
        if (supplier) decision.cart_item.supplier = supplier
      }
      const terseSupplierFollowUp = /^(?:yang\s+)?(?:terbaik|rekomendasi(?:nya)?)[.!?]?$/iu.test(pesan)
        && ['supplier', 'cart_show', 'cart_add', 'cart_update', 'cart_remove', 'forecast_applied'].includes(context.previousAction ?? '')
      const supplierRequest = decision.action === 'supplier' || terseSupplierFollowUp
      const refersToEarlier = /\b(?:kedua|keduanya|dua|semua|ketiga|ketiganya|itu|tadi|tersebut|sesuai rekomendasi)\b/iu.test(pesan)
      const preparingPurchase = decision.action === 'draft' || decision.action === 'cart_add'
      const hasQuantity = /\b\d+(?:[.,]\d+)?\s*(?:kg|kilo|gram|ons|g|ml|liter|l|pcs|butir|ikat)\b/iu.test(cartText)
      const useForecast = (supplierRequest && !decision.message.trim()) || (preparingPurchase && refersToEarlier)
      const followsSupplier = Boolean(supplierFollowUp || terseSupplierFollowUp || refersToEarlier)
      const contextMessages = supplierRequest && followsSupplier && !decision.message.trim()
        && context.previousAction === 'supplier' && context.supplierMaterials?.length
        ? [context.supplierMaterials.join(' dan ')]
        : useForecast && context.forecastMaterials?.length
        ? [context.forecastMaterials.join(' dan ')]
        : refersToEarlier ? [...context.messages, context.previousAssistantReply ?? ''] : []
      let materials = supplierRequest || preparingPurchase
        ? await materialsInMessage(pesan, contextMessages)
        : []
      const recent = [...context.messages, pesan.slice(0, 500)].slice(-6)
      const remember = <T extends { jawaban?: unknown }>(answer: T, action = decision.action): T => {
        context.messages = recent
        context.previousAction = action
        context.previousAssistantReply = typeof answer.jawaban === 'string' ? answer.jawaban.slice(0, 1200) : undefined
        return answer
      }
      if (supplierRequest) {
        const cart = await cartSupplierTargets(userId, conversation)
        if (publicView) {
          const unresolved = [...new Set(cart.filter(item => !item.supplierName).map(item => item.materialName))]
          const exact = materials.find(name => name.toLocaleLowerCase('id') === publicMaterial.toLocaleLowerCase('id'))
          const targets = publicMaterial ? (exact ? [exact] : materials.length ? materials : [publicMaterial])
            : context.previousAction === 'supplier' && context.supplierView === 'public' && context.supplierMaterials?.length ? context.supplierMaterials
            : unresolved.length ? unresolved
            : context.previousAction === 'supplier' && context.supplierMaterials?.length ? context.supplierMaterials
            : [...new Set(cart.map(item => item.materialName))]
          if (targets.length !== 1) {
            return remember({ action: 'supplier', outcome: 'needs_clarification',
              jawaban: targets.length ? 'Mau lihat kandidat publik untuk bahan mana: ' + targets.slice(0, 6).join(', ') + '?'
                : 'Mau cari kandidat publik untuk bahan apa? Contoh: “kandidat supplier daging ayam”.' }, 'supplier')
          }
          const [name] = targets
          const material = await prisma.bahanBaku.findFirst({
            where: { ...activeMaterial, nama: { equals: name, mode: 'insensitive' } },
            select: { id: true, satuan: true },
          })
          const candidates = await publicCandidateDirectory(name, material ?? undefined)
          context.supplierView = 'public'
          context.supplierMaterials = [name]
          return remember({ action: 'supplier', dataLabel: 'public_directory_snapshot',
            jawaban: candidates.text || 'Belum ada kandidat publik dengan bukti produk yang cocok untuk ' + name + '.' }, 'supplier')
        }
        delete context.supplierOffer
        context.supplierView = 'operational'
        const key = (value: string) => value.normalize('NFKC').toLowerCase().trim()
        const named = cart.filter(item => key(pesan).includes(key(item.materialName)))
        const explicitOutsideCart = !named.length && !!decision.message.trim()
          && key(pesan).includes(key(decision.message))
        if (cart.length && !explicitOutsideCart) {
          const targets = (named.length ? named : cart).slice(0, 30)
          const recommendations = await Promise.all(targets.map(async item => {
            const chosen = item.supplierName ? null : await recommendCartSupplier(item.materialId)
            const label = item.supplierName ? item.supplierName + ' (pilihan di keranjang)'
              : chosen?.label ?? 'belum ada supplier operasional yang cocok'
            return { text: '• ' + item.materialName + ' — ' + label,
              choices: chosen ? [{ itemId: item.id, supplierId: chosen.supplierId }] : [] }
          }))
          const choices = recommendations.flatMap(recommendation => recommendation.choices)
          context.supplierMaterials = targets.map(item => item.materialName).slice(0, 8)
          context.supplierOffer = choices.length ? { version: cart[0].version, choices, expiresAt: Date.now() + 15 * 60_000 } : undefined
          return remember({ action: 'supplier', dataLabel: process.env.SULTAF_LOCAL_DEMO_DATA === '1'
            ? 'caller_context_and_synthetic_demo' : 'caller_context',
            jawaban: 'Rekomendasi toko untuk keranjang\n\n' + recommendations.map(item => item.text).join('\n')
              + (choices.length ? '\n\nBalas “Pakai rekomendasi aja” untuk memilih toko yang disarankan, atau sebutkan pilihanmu per bahan.' : '') }, 'supplier')
        }
        if (!materials.length && !decision.message.trim() && followsSupplier && context.previousAction === 'supplier') {
          materials = context.supplierMaterials ?? []
        }
        const targets = materials.length ? materials : [decision.message.trim()].filter(Boolean)
        if (targets.length) context.supplierMaterials = targets.slice(0, 8)
        const answers = await Promise.all((targets.length ? targets : ['']).map(name =>
          answerAction({ action: 'supplier', message: name }, pesan, requestId, signal)))
        return remember({ action: 'supplier', jawaban: answers.map(answer => answer.jawaban).join('\n\n'),
          dataLabel: answers.find(answer => answer.dataLabel !== 'caller_context')?.dataLabel ?? 'caller_context',
          routingProvider: decision.routing_provider }, 'supplier')
      }
      if (decision.action === 'cart_add' && decision.cart_items?.length) {
        const parts = splitPurchaseParts(cartText)
        if (parts.length !== decision.cart_items.length) return {action:'clarify',outcome:'needs_clarification',
          jawaban:context.language === 'en' ? 'Please separate each item and quantity with a comma.' : 'Pisahkan tiap bahan dan jumlahnya dengan koma, ya.'}
        return remember(await addCartBatch(userId, conversation, decision.cart_items.map((item,index) => ({item, original:parts[index]}))))
      }
      if (preparingPurchase && !hasQuantity) {
        context.lastDraft = undefined
        if (materials.length) context.pendingPurchase = materials.slice(0, 6)
        const pendingName = decision.cart_item?.material || decision.message.trim()
        if (pendingName && pendingName.length <= 150 && !materials.length) {
          const followUp = await guidedPurchase(pendingName, context)
          if (followUp && 'jawaban' in followUp) return remember({action:'draft',outcome:'needs_clarification',jawaban:followUp.jawaban})
        }
        const names = new Intl.ListFormat('id').format(materials)
        return remember({ action: decision.action, outcome: 'needs_clarification', routingSource: decision.routing_source,
          jawaban: names ? 'Siap, ' + names + '. Berapa jumlah dan satuan yang mau dibeli?'
            : 'Mau tambah bahan apa? Sebutkan nama, jumlah, dan satuannya.' })
      }
      if (decision.action === 'cart_telegram' || decision.action === 'telegram') {
        if (role === 'KOKI') return submitCart(userId, conversation)
      }
      if (decision.action === 'clarify' && decision.clarification) return remember({ action:'clarify', outcome:'needs_clarification', jawaban:decision.clarification })
      if (decision.action === 'cart_telegram') return prepareCartTelegram(userId, conversation, requestId, signal)
      if (decision.action.startsWith('cart_') && !(decision.action === 'cart_add' && materials.length > 1)) {
        if (cancellation) {
          const fromSupplier = /^(.+?)\s+dari\s+(.+)$/iu.exec(cancellation[1])
          if (fromSupplier) decision.cart_item = { material: fromSupplier[1], supplier: fromSupplier[2] }
        }
        return remember(await answerCartAction(userId, conversation, decision, cartText))
      }
      if (decision.action === 'telegram') {
        return previewShoppingTelegram(pesan, context, requestId, signal, userId, conversation)
      }
      const answerDecision = decision.action === 'cart_add' ? { ...decision, action: 'draft' } : decision
      const data = await answerAction(answerDecision, cartText, requestId, signal)
      if (answerDecision.action === 'forecast') {
        context.forecastMaterials = []
        // Demo requests are explicit, and demo quantities stay out of the shopping context.
        if ((asksForDemo || (restockFollowUp && context.previousAction === 'forecast_demo')) && forecastDemoEnabled()) {
          const demo = await getStockForecast('', 1, true, requestId)
          const candidates = demo.items.flatMap(item =>
            item.projection && item.projection.suggestedPurchase > 0 ? [{ name: item.name, ...item.projection }] : [],
          ).sort((a, b) => (a.daysUntilEmpty ?? Infinity) - (b.daysUntilEmpty ?? Infinity)
            || b.suggestedPurchase - a.suggestedPurchase).slice(0, 3)
          const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 })
          const details = candidates.map(item => {
            const timing = item.daysUntilEmpty === null ? '' : item.daysUntilEmpty === 0
              ? ' · stok awal kosong' : ' · habis hari ke-' + item.daysUntilEmpty
            return '• ' + item.name + ': saran beli ' + number.format(item.suggestedPurchase) + ' ' + item.unit + timing
          })
          if (!details.length) details.push(demo.forecastStatus === 'available'
            ? 'Belum ada saran beli untuk skenario ini.' : 'Prediksi demo sedang tidak tersedia.')
          const answer = 'Demo 7 hari · prioritas restock simulasi\n' + details.join('\n')
            + '\n\nLihat semua bahan di Prakiraan. Untuk belanja, sebutkan jumlah pilihanmu.'
          return { ...remember({ jawaban: answer, dataLabel: 'synthetic_demo' }, 'forecast_demo'), action: 'forecast' }
        }
      }
      if (answerDecision.action === 'draft') {
        context.lastDraft = data.outcome === 'draft_ready' && typeof data.jawaban === 'string'
          && data.jawaban.length <= 400 ? data.jawaban : undefined
      }
      const answered = remember(data, answerDecision.action)
      if (answerDecision.action === 'forecast') {
        context.forecastMaterials = await materialsInMessage(String(data.jawaban ?? ''), [])
      }
      return { ...answered, action: answerDecision.action, routingSource: decision.routing_source, routingProvider: decision.routing_provider }
      }
      const turn = await runTurn()
      if (turn.action !== 'available') delete context.availabilityOffset
      const answer = typeof turn.jawaban === 'string' ? localizeReply(turn.jawaban, context.language ?? 'id') : ''
      context.turns = [...(context.turns ?? []), {user:rawMessage.slice(0,500),assistant:answer.slice(0,1200)}].slice(-6)
      context.previousAssistantReply = answer.slice(0,1200)
      if (!context.messages.length || context.messages.at(-1) !== pesan.slice(0,500)) context.messages = [...context.messages,pesan.slice(0,500)].slice(-6)
      return {...turn, jawaban:answer}
    })
    res.json({ ...result, conversationId: conversation, requestId })
    console.info(JSON.stringify({ event: 'ae_chat', requestId, userId,
      action: result.action, elapsedMs: Date.now() - started, status: 200 }))
  } catch (error) {
    console.warn(JSON.stringify({ event: 'ae_chat', requestId, userId,
      elapsedMs: Date.now() - started, status: 503,
      reason: error instanceof Error ? error.name : 'Error' }))
    res.status(503).json({
      jawaban: error instanceof RoutingUnavailableError
        ? 'Asisten belum bisa memproses pesan ini. Coba kirim ulang pesan atau sebutkan bahan dan kebutuhanmu lebih spesifik.'
        : 'Layanan asisten sedang tidak tersedia. Coba lagi atau gunakan menu Pesanan.',
      outcome: 'unavailable', requestId, conversationId: conversation,
    })
  }
})

function normalizePurchaseQuantities(message: string): string {
  const numbers: Record<string, string> = {
    nol: '0', setengah: '0,5', '1/2': '0,5', satu: '1', dua: '2', tiga: '3', empat: '4',
    lima: '5', enam: '6', tujuh: '7', delapan: '8', sembilan: '9', sepuluh: '10',
  }
  return message.replace(
    /\b(nol|setengah|1\/2|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh)(?=\s*(?:kg|kilo|gram|ons|g|ml|liter|l|pcs|butir|ikat)\b)/giu,
    word => numbers[word.toLowerCase()],
  )
}

async function telegramCommand(
  message: string, context: Context, requestId: string, signal: AbortSignal, userId: number, conversation: string,
  role: AuthUser['role'],
) {
  if (/^(?:tolong\s+)?kirim(?:kan)?\s+(?:isi\s+)?keranjang(?:\s+(?:ini|tadi))?\s+ke\s+(?:telegram|tele)[.!]?$/iu.test(message)) {
    return prepareCartTelegram(userId, conversation, requestId, signal)
  }
  const confirm = /^(?:konfirmasi|confirm)\s+telegram(?:\s+(\S+))?$/iu.exec(message)
  if (confirm) {
    if (process.env.SULTAF_TELEGRAM_PREVIEW_ONLY === '1') {
      return { action: 'telegram', outcome: 'preview_only',
        jawaban: 'Pratinjau Telegram tersedia. Pengiriman dinonaktifkan di Docker lokal.' }
    }
    if (role !== 'MANAJEMEN') {
      return { action: 'telegram', outcome: 'needs_approval', jawaban: 'Pengiriman Telegram perlu konfirmasi Manajemen.' }
    }
    const code = confirm[1]?.toUpperCase()
    const fromContext = code && context.telegram?.code === code ? context.telegram : undefined
    const ticketId = fromContext?.id ?? (code ? await claimCartTelegram(userId, conversation, code) : undefined)
    if (!ticketId) {
      return { action: 'telegram', outcome: 'needs_confirmation',
        jawaban: 'Gunakan kode pratinjau Telegram di percakapan ini. Jika isi keranjang berubah atau kode kedaluwarsa, buat pratinjau baru.' }
    }
    if (fromContext?.requestId) {
      const claimed = await prisma.chatPurchaseRequest.updateMany({
        where:{id:fromContext.requestId,status:'APPROVED',reviewedBy:userId}, data:{status:'SENDING'},
      })
      if (!claimed.count) return {action:'telegram',outcome:'needs_confirmation',
        jawaban:'Pengajuan ini sudah diproses. Cek status pengajuan sebelum mengirim ulang.'}
    }
    if (fromContext) delete context.telegram
    let outcome = 'delivery_unknown'
    let jawaban = 'Status pengiriman belum bisa dipastikan. Cek grup Telegram sebelum mencoba lagi.'
    try {
      const result = await callAe('actions/execute', { action_id: ticketId, confirmed: true }, requestId, signal)
      if (result.status === 'sent') {
        outcome = 'sent'
        jawaban = 'Pesan terkirim ke Telegram.'
      } else if (result.status === 'mocked') {
        outcome = 'mocked'
        jawaban = 'Telegram belum dikonfigurasi. Pesan belum dikirim.'
      } else if (result.status === 'failed') {
        outcome = 'failed'
        jawaban = 'Pengiriman belum berhasil sepenuhnya. Cek grup Telegram sebelum mencoba lagi.'
      }
    } catch {
      // An upstream timeout may occur after delivery. Do not retry a confirmed send.
    }
    if (fromContext?.requestId) await prisma.chatPurchaseRequest.updateMany({
      where:{id:fromContext.requestId,status:'SENDING'},
      data:{status:outcome === 'sent' ? 'SENT' : outcome === 'failed' || outcome === 'mocked' ? 'DELIVERY_FAILED' : 'DELIVERY_UNKNOWN'},
    })
    return { action: 'telegram', outcome, jawaban }
  }
  const explicit = /^kirim(?:\s+pesan)?\s+(?:ke\s+)?(?:telegram|tele)\s*:\s*([\s\S]*)$/iu.exec(message)
  if (explicit) return previewTelegram(explicit[1].trim(), context, requestId, signal)
  if (/\b(?:kirim(?:kan)?|buat(?:kan)?)\b.*\b(?:telegram|tele)\b/iu.test(message)
    && /\b(?:stok|persediaan)\b/iu.test(message)) {
    return previewShoppingTelegram(message, context, requestId, signal, userId, conversation)
  }
  if (/^(?:(?:tolong|oke|iya|ya)[, ]+)?(?:kirim(?:kan)?|buat(?:kan)?)(?:\s+(?:pesan|draft(?:\s+(?:ini|tadi))?|ringkasan(?:\s+(?:ini|tadi))?))?\s+(?:ke\s+)?(?:telegram|tele)[.!]?$/iu.test(message)
    || (context.previousAction === 'telegram' && /^(?:ya\s+)?(?:pesanan|belanja)(?:\s+(?:gw|gue|saya|tadi|ini))?[.!]?$/iu.test(message))) {
    return previewShoppingTelegram(message, context, requestId, signal, userId, conversation)
  }
}

async function previewShoppingTelegram(message: string, context: Context, requestId: string,
  signal: AbortSignal, userId: number, conversation: string) {
  context.previousAction = 'telegram'
  if (/\b(?:stok|persediaan)\b/iu.test(message)) {
    const names = await materialsInMessage(message, [])
    const summary = await answerAction({ action: names.length ? 'stock' : 'catalog', message: names.join(' dan ') },
      message, requestId, signal)
    if (typeof summary.jawaban === 'string' && summary.jawaban.length <= 400) {
      return previewTelegram(summary.jawaban, context, requestId, signal)
    }
    return { action: 'telegram', outcome: 'needs_clarification',
      jawaban: 'Ringkasan stok terlalu panjang. Sebutkan bahan yang mau dimasukkan ke pesan Telegram.' }
  }
  if (!/\b(?:draft|draf)\b/iu.test(message) && (await cartSupplierTargets(userId, conversation)).length) {
    return prepareCartTelegram(userId, conversation, requestId, signal)
  }
  return previewTelegram(draftForTelegram(message, context) || context.lastDraft, context, requestId, signal)
}

function draftForTelegram(message: string, context: Context): string | undefined {
  return /\b(?:draft|draf|ringkasan)\b/iu.test(message) ? context.lastDraft : undefined
}

async function previewTelegram(text: string | undefined, context: Context, requestId: string, signal: AbortSignal) {
  if (!text || text.length > 400) {
    return { action: 'telegram', outcome: 'needs_clarification',
      jawaban: 'Tulis pesan yang ingin dikirim, maksimal 400 karakter. Contoh\nKirim Telegram: Tolong cek stok ayam hari ini.' }
  }
  if (process.env.SULTAF_TELEGRAM_PREVIEW_ONLY === '1') {
    return { action: 'telegram', outcome: 'preview_only',
      jawaban: 'Pratinjau untuk Telegram\n\n' + text + '\n\nPengiriman dinonaktifkan di Docker lokal.' }
  }
  const proposal = await callAe('actions/telegram/preview', { text: telegramPreviewText(text) }, requestId, signal)
  if (typeof proposal.id !== 'string' || !/^act_[a-f0-9]{32}$/.test(proposal.id)
    || proposal.kind !== 'telegram_summary' || proposal.requires_confirmation !== true
    || !Number.isSafeInteger(proposal.expires_in_seconds) || proposal.expires_in_seconds < 30) {
    throw new Error('Pratinjau Telegram tidak valid')
  }
  const code = randomUUID().slice(0, 8).toUpperCase()
  context.telegram = { id: proposal.id, code,
    expiresAt: Date.now() + Math.min(proposal.expires_in_seconds, 900) * 1000 }
  return { action: 'telegram', outcome: 'needs_confirmation',
    jawaban: 'Pratinjau untuk grup Telegram\n\n' + text
      + '\n\nUntuk mengirim, balas “Konfirmasi Telegram ' + code + '” di percakapan ini.' }
}

function incomingEntryReply(message: string, role: AuthUser['role']): string | undefined {
  const text = message.normalize('NFKC').toLowerCase()
  const inventory = /\b(?:barang masuk|penerimaan barang|stok masuk|pembelian)\b/u
  const completedPurchase = /\b(?:habis|baru(?: saja)?|sudah|udah|telah)\s+(?:membeli|beli|menerima|terima)\b/u
  const entry = /\b(?:catat(?:kan)?|input(?:kan)?|simpan(?:kan)?|masuk(?:kan|in)|tambah(?:kan)?)\b/u
  const target = /\b(?:database|stok|penerimaan)\b/u
  if (/\b(?:jangan|tidak perlu|gak usah|ga usah|nggak usah)\s+(?:catat|input|simpan|masuk|tambah)/u.test(text)) {
    return
  }
  if (!entry.test(text) || !(inventory.test(text) || (completedPurchase.test(text) && target.test(text)))) {
    return
  }
  const nextStep = role === 'KOKI'
    ? 'Minta Manajemen atau Logistik memasukkan bahan, jumlah, dan toko di menu Barang Masuk.'
    : 'Buka menu Barang Masuk, lalu periksa bahan, jumlah, dan toko sebelum menyimpan.'
  return 'Pembelian belum tercatat dan stok belum berubah. ' + nextStep
}

async function materialsInMessage(message: string, earlier: string[]): Promise<string[]> {
  const catalog = await prisma.bahanBaku.findMany({
    where: activeMaterial, select: { nama: true }, orderBy: { nama: 'asc' },
  })
  const words = (value: string) => ' ' + value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' '
  for (const candidate of [message, ...earlier.slice().reverse()]) {
    const text = words(candidate)
    const names = catalog.filter(item => text.includes(words(item.nama)))
      .map(item => item.nama)
      .sort((a, b) => text.indexOf(words(a)) - text.indexOf(words(b)))
    if (names.length) return names.slice(0, 8)
  }
  return []
}

async function answerAction(
  decision: { action: string; message: string; source_type?: string },
  original: string, requestId: string, signal: AbortSignal,
): Promise<Record<string, unknown>> {
  const { action, message } = decision
  const reply = (jawaban: string) => ({ jawaban, dataLabel: 'caller_context' })
  if (['catalog', 'available', 'safe', 'empty', 'low', 'stock', 'supplier', 'forecast', 'draft'].includes(action)) {
    const materials = await prisma.bahanBaku.findMany({
      where: activeMaterial,
      orderBy: { nama: 'asc' },
    })
    const key = (value: string) => value.normalize('NFKC').toLowerCase().trim()
    const matches = materials.filter(item => key(item.nama).includes(key(message))
      || (message.length > 2 && key(message).includes(key(item.nama))))
    if (action === 'draft') {
      if (!materials.length) return reply('Master bahan masih kosong. Tambahkan bahan sebelum membuat draft.')
      const generated = await callAe('procurement/generate', {
        message: original,
        confirmed_quantities_only: true,
        catalog: materials.map(item => ({
          id_bahan: materialUuid(item.id), nama_bahan: item.nama, satuan: item.satuan,
          aliases: [item.nama],
        })),
        recipes: [], supplier_offers: [],
      }, requestId, signal)
      const ids = new Map(materials.map(item => [materialUuid(item.id), item.id]))
      const items = generated.draft_items
      if (!Array.isArray(items) || items.some(item => !ids.has(item.id_bahan))) {
        throw new Error('Bahan draft invalid')
      }
      const names = new Map(materials.map(item => [materialUuid(item.id), item.nama]))
      const details = items.map(item =>
        '• ' + names.get(item.id_bahan) + ': ' + item.quantity + ' ' + item.unit,
      )
      const answer = generated.outcome === 'draft_ready' && details.length
        ? ['Draft belanja', details.join('\n'), 'Konfirmasi harga dan toko sebelum membuat pesanan.'].join('\n\n')
        : String(generated.assistant_message || 'Periksa rincian draft belanja.')
      return { ...reply(answer),
        outcome: generated.outcome,
        draft: { ...generated, draft_items: items.map(item => ({ ...item, bahanId: ids.get(item.id_bahan) })) },
      }
    }
    if (action === 'supplier') {
      if (!message) return reply('Untuk bahan apa kamu ingin mencari supplier terdaftar?')
      const exact = matches.filter(item => key(item.nama) === key(message))
      const choices = exact.length ? exact : matches
      if (!choices.length) return reply('Bahan “' + message + '” belum bisa dicocokkan. Coba sebut nama bahan di Master Bahan.')
      if (choices.length > 1) return reply('Maksudmu yang mana: ' + choices.slice(0, 5).map(item => item.nama).join(', ') + '?')
      const [item] = choices
      const suppliers = await operationalSuppliers(item.id, 2)
      if (!suppliers.length) return reply('Belum ada supplier operasional yang cocok untuk ' + item.nama + '.')
      const [first, alternative] = suppliers
      const source = first.ratingSource ? '\nSumber rating: ' + first.ratingSource : ''
      return { jawaban: 'Untuk ' + item.nama + ', coba ' + supplierLabel(first) + '.'
        + (alternative ? '\nAlternatif: ' + supplierLabel(alternative) + '.' : '')
        + '\nCek harga dan ketersediaan sebelum membeli.' + source,
        dataLabel: suppliers.some(shop => shop.verification === 'DS_DEMO')
          ? 'caller_context_and_synthetic_demo' : 'caller_context' }
    }
    let rows = materials
    if (action === 'stock') {
      if (message) rows = matches
    }
    if (action === 'available') rows = rows.filter(item => Number(item.stokTotal) > 0)
    if (action === 'safe') rows = rows.filter(item => Number(item.stokTotal) > Number(item.stokMinimum))
    if (action === 'empty') rows = rows.filter(item => Number(item.stokTotal) === 0)
    if (action === 'low' || action === 'forecast') rows = rows.filter(
      item => Number(item.stokTotal) <= Number(item.stokMinimum),
    )
    if (action === 'forecast') {
      const summary = formatStock(rows, action)
      return reply(summary + '\n\nRiwayat pemakaian terverifikasi belum cukup untuk memprediksi stok.'
        + (forecastDemoEnabled() ? ' Ketik “demo prediksi” untuk melihat simulasi, atau sebutkan bahan yang mau dibeli.' : ''))
    }
    return reply(formatStock(rows, action))
  }
  const legacy: Record<string, string> = { orders: 'pesanan', incoming: 'masuk', usage: 'digunakan' }
  if (legacy[action]) return reply(await replyFromDatabase(legacy[action]))
  if (action === 'knowledge' || action === 'menu_impact' || action === 'menu_list') {
    const knowledge = await callAe('assistant/knowledge', {
      message: message || original,
      source_type: decision.source_type || (action === 'menu_impact' || action === 'menu_list' ? 'recipe' : 'knowledge'),
    }, requestId, signal)
    if (typeof knowledge.answer !== 'string') throw new Error('Jawaban AE invalid')
    const label = knowledge.data_label === 'synthetic_demo' ? 'Data simulasi.\n' : ''
    return { jawaban: label + knowledge.answer, sources: knowledge.sources || [],
      dataLabel: knowledge.data_label, aeRequestId: knowledge.request_id }
  }
  const answers: Record<string, string> = {
    greeting: 'Halo! Saya bisa cek stok aktual, cari supplier, atau bantu buat draft belanja.',
    menu_sales: 'Data penjualan menu belum tersedia untuk menentukan menu terlaris.',
    clarify: 'Bisa jelaskan bahan, menu, atau kebutuhan belanja yang ingin dibantu?',
    out_of_scope: 'Saya membantu pengadaan bahan, stok, resep, dan supplier restoran.',
  }
  if (answers[action]) return reply(answers[action])
  throw new Error('Layanan interpretasi tidak tersedia')
}

function formatStock(
  rows: { nama: string; stokTotal: unknown; stokMinimum: unknown; satuan: string }[], action: string,
): string {
  const heading = process.env.SULTAF_LOCAL_DEMO_DATA === '1' ? 'Stok database latihan lokal' : 'Stok aktual'
  if (!rows.length) {
    if (action === 'low' || action === 'forecast') return heading + ' masih di atas minimum. Belum ada restock mendesak.'
    if (action === 'safe') return 'Tidak ada bahan dengan stok di atas batas minimum.'
    if (action === 'empty') return 'Tidak ada bahan dengan stok nol.'
    if (action === 'stock') return 'Bahan tersebut belum ditemukan di Master Bahan.'
    return 'Belum ada bahan yang memenuhi kriteria.'
  }
  const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })
  return heading + '\n\n' + rows.map(item =>
    '• ' + item.nama + ' — ' + number.format(Number(item.stokTotal)) + ' ' + item.satuan
      + ' (min. ' + number.format(Number(item.stokMinimum)) + ' ' + item.satuan + ')',
  ).join('\n')
}
