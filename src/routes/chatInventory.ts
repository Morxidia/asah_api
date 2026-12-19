import { prisma } from '../prisma.ts'
import { materialCandidates } from './materialCatalog.ts'
import type { Context, Decision, PendingBatch } from './chatAe.ts'

const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })
const normalize = (text: string) => text.normalize('NFKC').trim().toLocaleLowerCase('id').replace(/\s+/g, ' ')
const amountPattern = /^(.*?)\s*(-?\d{1,9}(?:[.,]\d{1,3})?)\s*(kg|kilo|gram|gr|ons|g|ml|liter|l|pcs|butir|ikat)$/iu
const purchasePrefix = /^(?:(?:tolong |aku (?:mau|ingin) |saya (?:mau|ingin) |(?:gue|gw|aku|saya) mau |mau )?(?:beli|tambah|tambahkan|tambahin) |(?:aku|saya|gue|gw) (?:mau|ingin) |mau )/iu

type CartEntry = { item: NonNullable<Decision['cart_item']>; original: string }
const explicitAdd = /^(?:(?:tolong|(?:(?:aku|saya|gw|gue) )?(?:mau|mo|ingin))\s+)?(?:beli|tambah|tambahkan|tambahin|buy|add)\s+/iu
const materialName = /^[\p{L}][\p{L}\p{N}\s-]{1,100}$/u

export function splitPurchaseParts(message: string) {
  return message.split(/;|\r?\n|[.,](?!\d)|\s+(?:dan|sama|and)\s+/iu)
    .map(part => normalize(part.replace(/[.!?]+$/u, '')).replace(explicitAdd, ''))
    .filter(Boolean)
}

export function cartQuantityChanges(message: string): CartEntry[] | null {
  const parts = splitPurchaseParts(message)
  if (!parts.length || parts.length > 10) return null
  const entries: CartEntry[] = []
  for (const part of parts) {
    const match = amountPattern.exec(part)
    const material = match?.[1].trim()
    if (!match || !material || !materialName.test(material)) return null
    const quantity = Number(match[2].replace(',', '.'))
    if (quantity <= 0) return null
    entries.push({ item: { material, quantity, unit: match[3] }, original: part })
  }
  return entries
}

export async function groupedPurchase(message: string, pending: string[] = []): Promise<
  { entries: CartEntry[] } | { parts: string[] } | { pendingMaterials: string[] } | { jawaban: string } | null
> {
  const input = message.trim()
  const explicit = explicitAdd.test(input)
  const parts = splitPurchaseParts(input)
  if (parts.length < 2) return null
  const hasNamedAmount = (part: string) => {
    const amount = amountPattern.exec(part)
    return Boolean(amount && materialName.test(amount[1].trim()))
  }
  if (!explicit && !(parts.every(hasNamedAmount) || (pending.length > 0 && parts.some(hasNamedAmount)))) return null
  if (parts.length > 10 || parts.some(part => part.length > 500)) {
    return { jawaban: 'Pisahkan daftar menjadi maksimal 10 bahan per pesan.' }
  }
  if (explicit && parts.length <= 6 && parts.every(part => materialName.test(part))) {
    const matches = await Promise.all(parts.map(part => materialCandidates(prisma, part)))
    if (matches.every(group => group.length === 1)) {
      return { pendingMaterials: [...new Set(matches.map(group => group[0].nama))] }
    }
  }
  const entries: CartEntry[] = []
  for (const part of parts) {
    const amount = amountPattern.exec(part)
    const material = amount?.[1].trim()
    if (!amount || !material || !materialName.test(material)) {
      return { parts }
    }
    const quantity = Number(amount[2].replace(',', '.'))
    if (quantity <= 0) return { jawaban: 'Belum ada bahan ditambahkan. Jumlah ' + material + ' harus lebih dari nol.' }
    const unit = amount[3] === 'gr' ? 'g' : amount[3]
    const matchingPending = pending.filter(name => (' ' + normalize(name) + ' ').includes(' ' + material + ' '))
    const resolved = matchingPending.length === 1 ? matchingPending[0] : material
    // Use only a previously confirmed ingredient name and the quantity in this fragment.
    const original = resolved === material ? part : resolved + ' ' + amount[2] + ' ' + unit
    entries.push({ item: { material: resolved, quantity, unit }, original })
  }
  return { entries }
}

export async function missingBatchQuantity(parts: string[]): Promise<PendingBatch | null> {
  const withQuantity = /(?:^|\s)\d+(?:[.,]\d+)?\s*(?:kg|kilo|gram|gr|ons|g|ml|liter|l|pcs|butir|ikat)(?:\s|$)/iu
  const missing = parts.map((part, index) => withQuantity.test(part) ? -1 : index).filter(index => index >= 0)
  if (missing.length !== 1 || !materialName.test(parts[missing[0]])) return null
  const matches = await materialCandidates(prisma, parts[missing[0]])
  const material = matches.length === 1 ? matches[0] : null
  return material ? { parts, missingIndex: missing[0], material: material.nama, unit: material.satuan,
    expiresAt: Date.now() + 15 * 60_000 } : null
}

export function resumeBatch(message: string, batch: PendingBatch): string | null {
  const amount = amountPattern.exec(normalize(message.replace(/[.!?]+$/u, '')))
  if (!amount || (amount[1] && normalize(amount[1]) !== normalize(batch.material))) return null
  const parts = [...batch.parts]
  parts[batch.missingIndex] = batch.material + ' ' + amount[2] + ' ' + amount[3]
  return 'Beli ' + parts.join(', ')
}

export function stockQuestion(message: string): string | null {
  const match = /^(?:tolong )?(?:(?:cek|lihat|tampilkan) (?:stok|stock)|(?:stok|stock)(?=\s|$))\s*(.*)$/iu
    .exec(message.trim().replace(/[.!?]+$/u, ''))
  if (!match || /\b(?:menipis|habis|kurang|kosong|aman|rendah|tersedia)\b/iu.test(match[1])) return null
  return match[1].replace(/^(?:barang|bahan)(?:\s+|$)/iu, '').replace(/\s+(?:berapa(?: banyak)?|dong|ya|aja)$/iu, '').trim()
}

export async function guidedPurchase(message: string, context: Context): Promise<
  { jawaban: string } | CartEntry | null
> {
  const clean = normalize(message.replace(/[.!?]+$/u, '')).replace(purchasePrefix, '').replace(/\s+(?:ya|dong|aja|nih|please)$/iu, '')
  const amount = amountPattern.exec(clean)
  const query = (amount?.[1] ?? clean).trim()
  const pending = context.pendingPurchase ?? []
  if ((!query && !pending.length) || (query && !materialName.test(query))) return null

  const candidates = query ? await materialCandidates(prisma, query) : await prisma.bahanBaku.findMany({
    where: { aktif: true, nama: { in: pending } },
    select: { nama: true, stokTotal: true, satuan: true }, orderBy: { nama:'asc' }, take:7,
  })
  const exact = candidates.filter(item => normalize(item.nama) === query)
  const matches = exact.length ? exact : candidates
  if (!matches.length) return null
  context.pendingPurchase = matches.map(item => item.nama).slice(0, 6)
  if (matches.length > 1) {
    return { jawaban: 'Mau yang mana?\n' + matches.slice(0, 6).map(item =>
      '• ' + item.nama + ' — stok ' + number.format(Number(item.stokTotal)) + ' ' + item.satuan,
    ).join('\n') + '\n\nSebutkan bahan dan jumlahnya.' }
  }

  const material = matches[0].nama
  if (!amount) return { jawaban: 'Mau beli ' + material + ' berapa ' + matches[0].satuan + '?' }
  const quantity = Number(amount[2].replace(',', '.'))
  if (!Number.isFinite(quantity) || quantity <= 0) return { jawaban: 'Jumlah beli harus lebih dari nol. Mau beli ' + material + ' berapa?' }
  const unit = amount[3] === 'gr' ? 'g' : amount[3]
  return { item: { material, quantity, unit }, original: material + ' ' + amount[2] + ' ' + unit }
}

export function availableStock(rows: {nama:string; stokTotal:unknown; stokMinimum:unknown; satuan:string}[],
  language: 'id'|'en', offset = 0, all = false) {
  const en = language === 'en'
  const demo = process.env.SULTAF_LOCAL_DEMO_DATA === '1'
  const low = (row: typeof rows[number]) => Number(row.stokTotal) <= Number(row.stokMinimum)
  const available = rows.filter(row => Number(row.stokTotal) > 0)
    .sort((a,b) => Number(low(b)) - Number(low(a)) || a.nama.localeCompare(b.nama,'id'))
  const count = available.length
  const urgent = available.filter(low).length
  const page = available.slice(offset, all ? undefined : offset + 8)
  const fmt = new Intl.NumberFormat(en ? 'en-US' : 'id-ID',{maximumFractionDigits:3})
  const lines = page.map(row => '• ' + row.nama + ' — ' + fmt.format(Number(row.stokTotal)) + ' ' + row.satuan
    + (low(row) ? (en ? ' (low)' : ' (menipis)') : ''))
  const next = offset + page.length
  const heading = en ? count + ' of ' + rows.length + ' ingredients in stock. ' + urgent + ' at or below minimum.'
    : count + ' dari ' + rows.length + ' bahan masih tersedia. ' + urgent + ' di antaranya mencapai atau di bawah batas minimum.'
  const hint = next < count ? (en ? 'Say “next” for more or “show all” for the full list.'
    : 'Ketik “lanjut” untuk melihat bahan berikutnya atau “lihat semua” untuk daftar lengkap.') : ''
  return {next, jawaban:[demo ? (en ? 'Local practice inventory' : 'Stok database latihan lokal') : '',
    heading, lines.join('\n'), hint].filter(Boolean).join('\n\n')}
}
