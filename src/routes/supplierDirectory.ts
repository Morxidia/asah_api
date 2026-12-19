import { prisma } from '../prisma.ts'
import type { Prisma } from '@prisma/client'

export function eligibleSupplier(): Prisma.TokoWhereInput {
  const statuses = ['OPERATIONAL']
  if (process.env.SULTAF_LOCAL_DEMO_DATA === '1') statuses.push('DS_DEMO')
  return { status: true, ai: { is: { statusVerifikasi: { in: statuses } } } }
}

export function approvedMaterial(profile: Prisma.JsonValue | null, materialId: number) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile) || !('aiSupplierApprovals' in profile)) {
    return true // Existing suppliers keep the scope assigned by Full Stack.
  }
  const approvals = profile.aiSupplierApprovals
  return Array.isArray(approvals) && approvals.some(entry =>
    entry && typeof entry === 'object' && !Array.isArray(entry) && entry.bahanId === materialId)
}

export async function operationalSuppliers(materialId: number, limit = 3) {
  const links = await prisma.bahanToko.findMany({
    where: { bahanId: materialId, BahanBaku: { aktif: true }, Toko: eligibleSupplier() },
    select: {
      harga: true,
      Toko: { select: { id: true, nama: true, ai: { select: {
        statusVerifikasi: true, ratingPublik: true, jumlahPenilaian: true, urlRating: true, tanggalAkses: true,
        profilPublik: true,
      } } } },
    },
  })
  return links.filter(({ Toko }) => approvedMaterial(Toko.ai?.profilPublik ?? null, materialId)).map(({ harga, Toko }) => {
    const evidence = Toko.ai!
    const rating = evidence.ratingPublik == null ? null : Number(evidence.ratingPublik)
    const sourcedRating = evidence.urlRating && rating !== null && rating > 0 && rating <= 5 ? rating : null
    return {
      supplierId: Toko.id, name: Toko.nama, price: harga == null ? null : Number(harga),
      rating: sourcedRating, ratingCount: sourcedRating === null ? null : evidence.jumlahPenilaian,
      ratingSource: sourcedRating === null ? null : evidence.urlRating,
      accessedAt: sourcedRating === null ? null : evidence.tanggalAkses,
      verification: evidence.statusVerifikasi,
    }
  }).sort((a, b) => Number(a.verification === 'DS_DEMO') - Number(b.verification === 'DS_DEMO')
    || (b.rating ?? 0) - (a.rating ?? 0)
    || (b.ratingCount ?? 0) - (a.ratingCount ?? 0)
    || (a.price ?? Infinity) - (b.price ?? Infinity)
    || a.name.localeCompare(b.name, 'id') || a.supplierId - b.supplierId).slice(0, limit)
}

export function supplierLabel(choice: Awaited<ReturnType<typeof operationalSuppliers>>[number]) {
  const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 })
  const kind = choice.verification === 'DS_DEMO' ? 'toko demo' : 'supplier operasional'
  const evidence = choice.rating === null ? 'rating bersumber belum tersedia'
    : number.format(choice.rating) + '/5' + (choice.ratingCount ? ' dari ' + number.format(choice.ratingCount) + ' penilaian' : '')
  return choice.name + ' (' + kind + ', ' + evidence + ')'
}

const productWords = (value: string) => value.normalize('NFKC').toLocaleLowerCase('id')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const ratableSource = (url: string | null) => Boolean(url && /^https?:\/\//iu.test(url))

export async function publicCandidateDirectory(materialName: string, material?: { id: number; satuan: string }) {
  const name = productWords(materialName)
  if (!name) return { text: '', shopIds: [] }
  const terms = name === 'ayam' || name === 'daging ayam' ? ['daging ayam', 'ayam potong', 'ayam broiler']
    : name === 'kambing' || name === 'daging kambing' ? ['daging kambing', 'karkas kambing', 'goat meat']
    : name === 'beras basmati' ? ['beras basmati', 'basmati rice'] : [name]
  const profiles = await prisma.tokoAI.findMany({
    where: { publicId: { not: null }, statusVerifikasi: 'PUBLIC_CANDIDATE' },
    include: { toko: { select: { nama: true } } },
  })
  const candidates = profiles.flatMap(store => {
    const profile = store.profilPublik
    if (!profile || typeof profile !== 'object' || Array.isArray(profile) || typeof profile.produk_bukti !== 'string') return []
    const products = profile.produk_bukti.split('|').map(product => product.trim())
    const evidence = products.filter(product => terms.some(term => (' ' + productWords(product) + ' ').includes(' ' + term + ' ')))
    if (!evidence.length) return []
    const rating = Number(store.ratingPublik)
    return [{ store, evidence, rating: rating > 0 && rating <= 5 && ratableSource(store.urlRating) ? rating : null }]
  }).sort((a,b) => (b.rating ?? 0)-(a.rating ?? 0)
    || (a.rating !== null && b.rating !== null ? (b.store.jumlahPenilaian ?? 0)-(a.store.jumlahPenilaian ?? 0) : 0)
    || a.store.toko.nama.localeCompare(b.store.toko.nama,'id')).slice(0,3)
  if (!candidates.length) return { text: '', shopIds: [] }

  const links = material ? await prisma.bahanToko.findMany({
    where: { bahanId: material.id, tokoId: { in: candidates.map(({store}) => store.tokoId) }, harga: { gt: 0 } },
    select: { tokoId: true, harga: true },
  }) : []
  const money = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 })
  const lines = candidates.map(({ store, evidence, rating }) => {
    const price = links.find(link => link.tokoId === store.tokoId)?.harga
    const ratingText = rating === null ? 'rating bersumber belum tersedia'
      : money.format(rating) + '/5' + (store.jumlahPenilaian == null ? '' : ' dari ' + money.format(store.jumlahPenilaian) + ' penilaian')
    const priceText = price != null && material ? 'harga tercatat Rp' + money.format(Number(price)) + '/' + material.satuan
      : 'harga bahan belum tersedia'
    const source = rating !== null ? store.urlRating : store.linkToko
    const summary = store.llmRingkasan as { strengths?: string[]; cautions?: string[] } | null
    const review = [
      summary?.strengths?.length ? 'dipuji soal ' + summary.strengths.slice(0, 2).join(', ') : '',
      summary?.cautions?.length ? 'keluhan soal ' + summary.cautions.slice(0, 2).join(', ') : '',
    ].filter(Boolean).join(' · ')
    return '• ' + store.toko.nama + ' — ' + ratingText + ', ' + priceText
      + '\n  Produk: ' + evidence.join(', ')
      + (review ? '\n  Catatan ulasan toko: ' + review : '')
      + (ratableSource(source) ? '\n  ' + (rating !== null ? 'Sumber rating: ' : 'Profil: ') + source : '')
      + (store.tanggalAkses ? ' (diakses ' + store.tanggalAkses.toISOString().slice(0,10) + ')' : '')
  })
  return {
    text: 'Kandidat publik untuk ' + materialName + '\n\n' + lines.join('\n\n')
      + '\n\nKonfirmasi harga dan stok langsung ke toko. Kandidat publik belum otomatis menjadi supplier operasional.',
    shopIds: candidates.map(({store}) => store.tokoId),
  }
}

export async function publicCandidates(materialName: string, material?: { id: number; satuan: string }) {
  return (await publicCandidateDirectory(materialName, material)).text
}

export async function recommendCartSupplier(materialId: number | null) {
  if (materialId === null) return null
  const [choice] = await operationalSuppliers(materialId, 1)
  return choice ? { supplierId: choice.supplierId, label: supplierLabel(choice) } : null
}
