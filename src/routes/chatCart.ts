import { shoppingTelegram } from './chatLanguage.ts'
import { approvedMaterial, eligibleSupplier } from './supplierDirectory.ts'
import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { allowRoles, requireAuth } from '../auth.ts'
import type { AuthUser } from '../auth.ts'
import { Prisma } from '@prisma/client'
import { prisma } from '../prisma.ts'
import { HttpError } from '../http.ts'
import { callAe } from './chatAe.ts'
import { materialCandidates } from './materialCatalog.ts'
import type { Decision, SupplierOffer } from './chatAe.ts'

export function conversationKey(value: unknown): string {
  const key = value ?? 'default'
  if (typeof key !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(key)) {
    throw new HttpError(400, 'ID percakapan tidak valid')
  }
  return key
}

const keyFor = (userId: number, conversationId: string) => ({ userId_conversationId: { userId, conversationId } })
const include = { items: { orderBy: { id: 'asc' } } } as const
const invalidateTelegram = { telegramTicket: null, telegramCode: null, telegramExpiresAt: null }
const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })
const clean = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ')
const words = (value: string) => clean(value).toLocaleLowerCase('id').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const contains = (text: string, part: string) => !!words(part) && ` ${words(text)} `.includes(` ${words(part)} `)
const quantityUnit = /(?<![\d.,])(\d{1,9}(?:[.,]\d{1,3})?)\s*([\p{L}]+)\b/giu

type Cart = Prisma.ChatCartGetPayload<{ include: typeof include }>
type Item = Cart['items'][number]

export function snapshot(cart: Cart | null, conversationId: string) {
  return { conversationId, version: cart?.version ?? 0,
    items: cart?.items.map(({ id, materialId, materialName, quantity, unit, supplierId, supplierName, supplierPublic }) => ({
      id, materialId, materialName, quantity: quantity.toString(), unit, supplierId, supplierName, supplierPublic,
      needsMaterialReview: materialId === null,
    })) ?? [] }
}

function itemLabel(item: Item) {
  const quantity = number.format(item.quantity.toNumber())
  const supplier = item.supplierName ? ` — ${item.supplierName}${item.supplierPublic ? ' (kandidat publik)' : ''}` : ''
  const review = item.materialId === null ? ' (cek Master Bahan)' : ''
  return `• ${item.materialName}: ${quantity} ${item.unit}${supplier}${review}`
}

export function cartText(cart: Cart | null) {
  return cart?.items.length ? 'Keranjang belanja\n\n' + cart.items.map(itemLabel).join('\n') : 'Keranjang masih kosong.'
}

export async function readCart(userId: number, conversationId: string) {
  return prisma.chatCart.findUnique({ where: keyFor(userId, conversationId), include })
}

export async function cartSupplierTargets(userId: number, conversationId: string) {
  const cart = await readCart(userId, conversationId)
  return cart?.items.map(({ id, materialId, materialName, supplierName }) => ({ id, materialId, materialName, supplierName, version: cart.version })) ?? []
}

function askSupplier(cart: Cart | null) {
  return cart?.items.some(item => !item.supplierName)
    ? '\n\nMau beli dari toko mana? Kalau belum punya pilihan, minta rekomendasi toko.'
    : ''
}

function addedItemsText(cart: Cart, previous: Item[]) {
  const quantities = new Map(previous.map(item => [item.id, item.quantity]))
  const added = cart.items.flatMap(item => {
    const before = quantities.get(item.id)
    const quantity = before ? item.quantity.sub(before) : item.quantity
    return quantity.gt(0) ? [itemLabel({ ...item, quantity })] : []
  })
  return 'Baru ditambahkan\n' + added.join('\n')
    + '\n\nTotal ' + cart.items.length + ' item di keranjang. Ketik “lihat keranjang” untuk rincian lengkap.'
}

async function lockedCart(tx: Prisma.TransactionClient, userId: number, conversationId: string) {
  // PostgreSQL serializes simultaneous creation. The no-op update locks the row
  // until the item mutation and ticket invalidation are committed.
  await tx.$executeRaw`INSERT INTO "ChatCart" ("userId", "conversationId")
    VALUES (${userId}, ${conversationId}) ON CONFLICT ("userId", "conversationId") DO NOTHING`
  return tx.chatCart.update({
    where: keyFor(userId, conversationId), data: { version: { increment: 0 } },
  })
}

async function changedCart(tx: Prisma.TransactionClient, id: number) {
  return tx.chatCart.update({ where: { id }, data: {
    version: { increment: 1 }, ...invalidateTelegram,
  }, include })
}

export const chatCartRouter = Router()
chatCartRouter.use(requireAuth, allowRoles('KOKI', 'MANAJEMEN'))

chatCartRouter.get('/', async (req, res) => {
  const { id: userId } = res.locals.authUser as AuthUser
  const conversationId = conversationKey(req.query.conversationId)
  res.setHeader('Cache-Control', 'no-store')
  res.json({ cart: snapshot(await readCart(userId, conversationId), conversationId) })
})

chatCartRouter.delete('/items/:id', async (req, res) => {
  const { id: userId } = res.locals.authUser as AuthUser
  const conversationId = conversationKey(req.query.conversationId)
  const itemId = Number(req.params.id)
  if (!/^[1-9]\d*$/.test(req.params.id) || itemId > 2147483647) {
    throw new HttpError(400, 'ID item keranjang tidak valid')
  }
  res.setHeader('Cache-Control', 'no-store')
  const cart = await prisma.$transaction(async tx => {
    const locked = await lockedCart(tx, userId, conversationId)
    const removed = await tx.chatCartItem.deleteMany({ where: { id: itemId, cartId: locked.id } })
    if (!removed.count) throw new HttpError(404, 'Item tidak ditemukan di keranjang ini')
    return changedCart(tx, locked.id)
  })
  res.json({ cart: snapshot(cart, conversationId) })
})

function requestedQuantity(message: string, quantity: unknown, unit: unknown) {
  if (typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity <= 0
    || typeof unit !== 'string' || unit.length > 40 || !/^[\p{L}]+$/u.test(unit)) return
  const canonical = (value: string) => ({ kilo: 'kg', gram: 'g', gr: 'g', liter: 'l' }[words(value)] ?? words(value))
  for (const match of message.normalize('NFKC').matchAll(quantityUnit)) {
    if (Number(match[1].replace(',', '.')) === quantity && canonical(match[2]) === canonical(unit)) {
      return { quantity: new Prisma.Decimal(match[1].replace(',', '.')),
        unit: canonical(match[2]) }
    }
  }
}

async function materialChoices(tx: Prisma.TransactionClient, material: string) {
  return materialCandidates(tx, material)
}

async function addCartItem(
  tx: Prisma.TransactionClient, cartId: number, input: NonNullable<Decision['cart_item']>, original: string,
  requireKnownMaterial = false,
) {
  const amount = requestedQuantity(original, input.quantity, input.unit)
  if (!amount || !contains(original, input.material) || (input.supplier && !contains(original, input.supplier))) {
    return 'Tulis nama bahan, jumlah, satuan, dan supplier jika sudah dipilih. Contoh: “Beli ayam 4,5 kg dari Daging Ayam Jogja.”'
  }
  const materials = await materialChoices(tx, input.material)
  if (materials.length > 1) return 'Pilih bahan yang dimaksud: ' + materials.map(row => row.nama).join(', ') + '.'
  const material = materials[0]
  if (input.supplier && !material) return 'Sebutkan bahan sesuai Master Bahan sebelum memilih supplier.'
  const stores = input.supplier ? await tx.toko.findMany({
    where: { nama: { equals: clean(input.supplier), mode: 'insensitive' }, ...eligibleSupplier(),
      BahanToko: { some: { bahanId: material.id } } },
    select: { id: true, nama: true, ai: { select: { profilPublik: true } } }, take: 2,
  }) : []
  const eligible = stores.filter(store => approvedMaterial(store.ai?.profilPublik ?? null, material.id))
  if (input.supplier && eligible.length !== 1) return 'Toko itu belum terdaftar sebagai supplier yang sesuai untuk bahan ini. Pilih rekomendasi lain atau tambahkan bahannya tanpa supplier dulu.'
  if (requireKnownMaterial && !material) return '“' + input.material + '” belum ada di Master Bahan.'
  const store = eligible[0]
  const materialName = material?.nama ?? clean(input.material)
  if (materialName.length > 150 || (store?.nama.length ?? 0) > 150) return 'Nama bahan atau toko terlalu panjang untuk keranjang.'
  const units = ({ g: ['g', 'gram', 'gr'], kg: ['kg', 'kilo'], l: ['l', 'liter'] }[amount.unit] ?? [amount.unit])
  const items = await tx.chatCartItem.findMany({
    where: { cartId, supplierId: store?.id ?? null, unit: { in: units } }, orderBy: { id: 'asc' },
  })
  const existing = items.find(item => (item.materialId === null || item.materialId === material?.id) && words(item.materialName) === words(materialName))
  const quantity = existing ? existing.quantity.add(amount.quantity) : amount.quantity
  if (quantity.gt('999999999.999')) return 'Jumlah pada item ini melebihi batas keranjang. Periksa lagi jumlahnya.'
  if (existing) await tx.chatCartItem.update({ where: { id: existing.id }, data: { quantity, materialId: material?.id ?? null, materialName } })
  else await tx.chatCartItem.create({ data: {
    cartId, materialId: material?.id, materialName, quantity, unit: amount.unit,
    supplierId: store?.id, supplierName: store?.nama, supplierPublic: false,
  } })
}

async function changeNamedItem(
  tx: Prisma.TransactionClient, cartId: number, decision: Decision, original: string,
) {
  const input = decision.cart_item!
  if (!contains(original, input.material) || (input.supplier && !contains(original, input.supplier))) {
    return 'Sebutkan nama bahan di keranjang dan supplier jika ada beberapa pilihan.'
  }
  const items = await tx.chatCartItem.findMany({ where: { cartId } })
  const matches = items.filter(item => contains(item.materialName, input.material)
    && (decision.action !== 'cart_remove' || !input.unit || words(item.unit) === words(input.unit))
    && (!input.supplier || (item.supplierName && contains(item.supplierName, input.supplier))))
  if (matches.length !== 1) {
    return matches.length ? 'Ada beberapa item yang cocok. Sebutkan supplier atau satuan pembeda, atau pilih item dari keranjang.\n\n'
      + matches.map(itemLabel).join('\n') : 'Bahan yang dimaksud belum ditemukan di keranjang.'
  }
  const id = matches[0].id
  if (decision.action === 'cart_remove') {
    await tx.chatCartItem.delete({ where: { id } })
    return
  }
  const amount = requestedQuantity(original, input.quantity, input.unit)
  if (!amount) return 'Sebutkan jumlah dan satuan baru, misalnya “ayam jadi 5 kg”.'
  await tx.chatCartItem.update({ where: { id }, data: amount })
}

export async function answerCartAction(userId: number, conversationId: string, decision: Decision, original: string) {
  if (decision.action === 'cart_show') {
    const current = await readCart(userId, conversationId)
    return { action: decision.action, jawaban: cartText(current) + askSupplier(current), cart: snapshot(current, conversationId) }
  }
  const input = decision.cart_item
  if (!input || typeof input.material !== 'string' || !words(input.material) || input.material.length > 150
    || (input.supplier != null && (typeof input.supplier !== 'string' || input.supplier.length > 150))) {
    return { action: decision.action, outcome: 'needs_clarification', jawaban: 'Bahan keranjang yang mana?' }
  }
  return prisma.$transaction(async tx => {
    const cart = await lockedCart(tx, userId, conversationId)
    const previous = decision.action === 'cart_add' ? await tx.chatCartItem.findMany({ where: { cartId: cart.id } }) : []
    const clarification = decision.action === 'cart_add'
      ? await addCartItem(tx, cart.id, input, original)
      : await changeNamedItem(tx, cart.id, decision, original)
    if (clarification) return { action: decision.action, outcome: 'needs_clarification', jawaban: clarification }
    const current = await changedCart(tx, cart.id)
    const status = { cart_add: 'Siap, sudah masuk keranjang.', cart_update: 'Jumlah diperbarui.', cart_remove: 'Bahan dihapus.' }
    return { action: decision.action, outcome: 'cart_updated',
      jawaban: status[decision.action as keyof typeof status] + '\n\n'
        + (decision.action === 'cart_add' ? addedItemsText(current, previous) : cartText(current)) + askSupplier(current),
      cart: snapshot(current, conversationId) }
  })
}


export async function addCartBatch(
  userId: number, conversationId: string,
  entries: { item: NonNullable<Decision['cart_item']>; original: string }[],
) {
  try {
    return await prisma.$transaction(async tx => {
      const cart = await lockedCart(tx, userId, conversationId)
      const previous = await tx.chatCartItem.findMany({ where: { cartId: cart.id } })
      for (const { item, original } of entries) {
        const clarification = await addCartItem(tx, cart.id, item, original, true)
        if (clarification) throw new HttpError(422, clarification)
      }
      const current = await changedCart(tx, cart.id)
      return { action: 'cart_add', outcome: 'cart_updated',
        jawaban: 'Semua bahan ditambahkan.\n\n' + addedItemsText(current, previous) + askSupplier(current),
        cart: snapshot(current, conversationId) }
    })
  } catch (error) {
    if (!(error instanceof HttpError) || error.status !== 422) throw error
    return { action: 'cart_add', outcome: 'needs_clarification',
      jawaban: 'Belum ada bahan ditambahkan. ' + error.message + ' Periksa lalu kirim ulang daftar.' }
  }
}

type QuantityChange = { item: NonNullable<Decision['cart_item']>; original: string }

export async function applySupplierOffer(
  userId: number, conversationId: string, offer: SupplierOffer, changes: QuantityChange[] = [],
) {
  const stale = { action: 'cart_supplier', outcome: 'needs_clarification',
    jawaban: 'Pilihan toko tadi sudah tidak berlaku. Minta rekomendasi toko terbaru untuk keranjang.' }
  return prisma.$transaction(async tx => {
    const cart = await lockedCart(tx, userId, conversationId)
    if (cart.version !== offer.version || !offer.choices.length) return stale
    const currentItems = await tx.chatCartItem.findMany({ where: { cartId: cart.id } })
    const items = currentItems.filter(item => item.supplierId === null && offer.choices.some(choice => choice.itemId === item.id))
    const links = await tx.bahanToko.findMany({
      where: { tokoId: { in: offer.choices.map(choice => choice.supplierId) },
        bahanId: { in: items.flatMap(item => item.materialId == null ? [] : [item.materialId]) },
        BahanBaku: { aktif: true }, Toko: eligibleSupplier() },
      select: { bahanId: true, tokoId: true, Toko: { select: { nama: true, ai: { select: { profilPublik: true } } } } },
    })
    const verified = offer.choices.map(choice => ({
      ...choice,
      shop: links.find(link => link.tokoId === choice.supplierId
        && items.find(item => item.id === choice.itemId)?.materialId === link.bahanId
        && approvedMaterial(link.Toko.ai?.profilPublik ?? null, link.bahanId)),
    }))
    if (items.length !== offer.choices.length || !verified.every(choice => choice.shop)) return stale

    const quantityUpdates = new Map<number, NonNullable<ReturnType<typeof requestedQuantity>>>()
    for (const { item, original } of changes) {
      const exact = currentItems.filter(row => words(row.materialName) === words(item.material))
      const matching = exact.length ? exact : currentItems.filter(row => contains(row.materialName, item.material))
      const amount = requestedQuantity(original, item.quantity, item.unit)
      if (matching.length !== 1 || !amount || quantityUpdates.has(matching[0].id)) {
        return { action: 'cart_supplier', outcome: 'needs_clarification',
          jawaban: 'Saya belum bisa mencocokkan satu jumlah akhir untuk “' + item.material
            + '”. Sebut nama bahan sesuai keranjang dan satu jumlah yang jelas. Keranjang belum berubah.' }
      }
      quantityUpdates.set(matching[0].id, amount)
    }
    for (const { itemId, supplierId, shop } of verified) {
      await tx.chatCartItem.update({ where: { id: itemId },
        data: { supplierId, supplierName: shop!.Toko.nama, supplierPublic: false } })
    }
    for (const [id, amount] of quantityUpdates) {
      await tx.chatCartItem.update({ where: { id }, data: amount })
    }
    const current = await changedCart(tx, cart.id)
    if (quantityUpdates.size) {
      const changed = current.items.filter(item => quantityUpdates.has(item.id)
        || offer.choices.some(choice => choice.itemId === item.id))
      const missing = changed.filter(item => !item.supplierName).map(item => item.materialName)
      const nextStep = missing.length
        ? '\n\nSupplier masih belum dipilih untuk ' + new Intl.ListFormat('id').format(missing) + '.'
        : ''
      return { action: 'cart_supplier', outcome: 'cart_updated',
        jawaban: 'Jumlah akhir dan supplier yang tersedia sudah diperbarui.\n\n'
          + changed.map(itemLabel).join('\n') + nextStep,
        cart: snapshot(current, conversationId) }
    }
    return { action: 'cart_supplier', outcome: 'cart_updated',
      jawaban: 'Supplier rekomendasi sudah dipilih.\n\n' + cartText(current) + askSupplier(current),
      cart: snapshot(current, conversationId) }
  })
}

export async function setCartSupplier(userId: number, conversationId: string, materialName: string, supplierName: string) {
  const reply = (jawaban: string) => ({ action: 'cart_supplier', outcome: 'needs_clarification', jawaban })
  return prisma.$transaction(async tx => {
    const cart = await lockedCart(tx, userId, conversationId)
    const items = await tx.chatCartItem.findMany({ where: { cartId: cart.id } })
    const matches = items.filter(item => words(item.materialName) === words(materialName))
    if (matches.length !== 1) {
      return reply(matches.length ? 'Ada beberapa item dengan nama bahan itu. Hapus atau gabungkan item dulu.'
        : 'Bahan itu belum ada di keranjang. Sebutkan nama bahan sesuai isi keranjang.')
    }
    const item = matches[0]
    const linked = item.materialId === null ? (await materialChoices(tx, item.materialName))
      .find(row => words(row.nama) === words(item.materialName)) : undefined
    const materialId = item.materialId ?? linked?.id
    if (materialId == null) return reply('Cocokkan bahan dengan Master Bahan dulu sebelum memilih supplier.')
    const supplier = await tx.toko.findFirst({
      where: { nama: { equals: clean(supplierName), mode: 'insensitive' }, ...eligibleSupplier(),
        BahanToko: { some: { bahanId: materialId, BahanBaku: { aktif: true } } } },
      select: { id: true, nama: true, ai: { select: { profilPublik: true } } },
    })
    if (!supplier || !approvedMaterial(supplier.ai?.profilPublik ?? null, materialId)) {
      return reply('Toko itu belum terdaftar sebagai supplier yang sesuai untuk bahan ini. Coba pilih dari rekomendasi.')
    }
    await tx.chatCartItem.update({
      where: { id: item.id },
      data: { supplierId: supplier.id, supplierName: supplier.nama, supplierPublic: false,
        ...(linked ? { materialId: linked.id, materialName: linked.nama } : {}) },
    })
    const current = await changedCart(tx, cart.id)
    return { action: 'cart_supplier', outcome: 'cart_updated',
      jawaban: 'Supplier diperbarui.\n\n' + cartText(current) + askSupplier(current), cart: snapshot(current, conversationId) }
  })
}

export function telegramPreviewText(text: string) {
  return process.env.SULTAF_LOCAL_DEMO_DATA === '1' ? '[UJI LOKAL · DATA SIMULASI]\n' + text : text
}

export async function prepareCartTelegram(userId: number, conversationId: string, requestId: string, signal: AbortSignal) {
  const cart = await readCart(userId, conversationId)
  if (!cart?.items.length) return { action: 'cart_telegram', outcome: 'needs_clarification',
    jawaban: 'Keranjang masih kosong.', cart: snapshot(cart, conversationId) }
  const preview = telegramPreviewText(shoppingTelegram(cart.items))
  if (preview.length > 4000) return { action: 'cart_telegram', outcome: 'needs_clarification',
    jawaban: 'Ringkasan keranjang melebihi 4.000 karakter. Kurangi isi keranjang sebelum membuat pratinjau.' }
  if (process.env.SULTAF_TELEGRAM_PREVIEW_ONLY === '1') {
    return { action: 'cart_telegram', outcome: 'preview_only', cart: snapshot(cart, conversationId),
      jawaban: 'Pratinjau untuk Telegram\n\n' + preview + '\n\nPengiriman dinonaktifkan di Docker lokal.' }
  }
  const proposal = await callAe('actions/telegram/preview', { text: preview }, requestId, signal)
  if (typeof proposal.id !== 'string' || !/^act_[a-f0-9]{32}$/.test(proposal.id) || proposal.kind !== 'telegram_summary'
    || proposal.requires_confirmation !== true || !Number.isSafeInteger(proposal.expires_in_seconds)
    || proposal.expires_in_seconds < 30) throw new Error('Tiket Telegram keranjang tidak valid')
  const code = randomUUID().slice(0, 8).toUpperCase()
  const expiresAt = new Date(Date.now() + Math.min(proposal.expires_in_seconds, 900) * 1000)
  const saved = await prisma.chatCart.updateMany({
    where: { id: cart.id, version: cart.version },
    data: { telegramTicket: proposal.id, telegramCode: code, telegramExpiresAt: expiresAt },
  })
  if (!saved.count) return { action: 'cart_telegram', outcome: 'needs_confirmation',
    jawaban: 'Keranjang baru saja berubah. Buat pratinjau lagi.' }
  return { action: 'cart_telegram', outcome: 'needs_confirmation', cart: snapshot(cart, conversationId),
    telegram: { code, preview, version: cart.version, expiresAt: expiresAt.toISOString() },
    jawaban: 'Pratinjau untuk Telegram\n\n' + preview
      + '\n\nManajemen dapat membalas “Konfirmasi Telegram ' + code + '”.' }
}

export async function claimCartTelegram(userId: number, conversationId: string, code: string) {
  const cart = await readCart(userId, conversationId)
  if (!cart?.telegramTicket || cart.telegramCode !== code) return
  const claimed = await prisma.chatCart.updateMany({
    where: { id: cart.id, version: cart.version, telegramCode: code, telegramTicket: cart.telegramTicket,
      telegramExpiresAt: { gt: new Date() } },
    data: invalidateTelegram,
  })
  if (claimed.count) return cart.telegramTicket
}

export async function importRecipeCart(userId: number, conversationId: string,
  entries: { name: string; quantity: number; unit: string; supplier_name: string | null }[]) {
  return prisma.$transaction(async tx => {
    const cart = await lockedCart(tx, userId, conversationId)
    for (const entry of entries) {
      const matches = await materialCandidates(tx, entry.name)
      const material = matches.length === 1 ? matches[0] : null
      const supplier = entry.supplier_name ? await tx.toko.findFirst({where:{nama:{equals:entry.supplier_name,mode:'insensitive'},status:true}}) : null
      await tx.chatCartItem.create({data:{cartId:cart.id,materialId:material?.id,materialName:material?.nama ?? entry.name,
        quantity:entry.quantity,unit:entry.unit,supplierId:supplier?.id,supplierName:entry.supplier_name,
        supplierPublic:false}})
    }
    const current = await changedCart(tx,cart.id)
    return {action:'cart_add',outcome:'cart_updated',jawaban:'Draft dimasukkan ke keranjang.\n\n'+cartText(current),cart:snapshot(current,conversationId)}
  })
}
