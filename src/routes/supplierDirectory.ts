import { prisma } from '../prisma.ts'
import { callAe } from './chatAe.ts'

export function productCategory(message: string): string[] {
  const q = message.normalize('NFKC').toLowerCase()
  if (/kambing|domba/.test(q)) return ['daging kambing', 'karkas kambing', 'goat meat']
  if (/ayam/.test(q)) return ['daging ayam', 'ayam potong', 'ayam broiler']
  if (/sapi|beef/.test(q)) return ['daging sapi', 'beef']
  if (/basmati/.test(q)) return ['basmati']
  if (/beras/.test(q)) return ['beras']
  if (/rempah|bumbu/.test(q)) return ['rempah', 'bumbu']
  return [q.trim()]
}

type SupplierChoice = { supplierId: number; label: string }

export function publicCandidates(message: string, requestId: string, signal: AbortSignal): Promise<string>
export function publicCandidates(message: string, requestId: string, signal: AbortSignal, compact: true): Promise<SupplierChoice | null>
export async function publicCandidates(message: string, requestId: string, signal: AbortSignal, compact = false): Promise<string | SupplierChoice | null> {
  const terms = productCategory(message)
  if (!terms[0]) return compact ? null : ''
  const stores = await prisma.toko.findMany({
    where: { publicId: { not: null } }, orderBy: { publicId: 'asc' },
  })
  const selected = stores.filter(store => {
    const profile = store.profilPublik as Record<string, unknown> | null
    const products = String(profile?.produk_bukti || '').toLowerCase()
    return terms.some(term => products.includes(term))
      || store.nama.toLowerCase().includes(message.toLowerCase())
  }).slice(0, 10)
  if (!selected.length) return compact ? null : ''
  let ordered = selected.slice(0, 5)
  try {
    const result = await callAe('supplier/grounded', {
      message,
      candidates: selected.map(store => {
        const profile = store.profilPublik as Record<string, unknown>
        const summary = store.llmRingkasan as { strengths?: string[]; cautions?: string[] } | null
        const nlp = store.nlpRingkasan as { aspectCounts?: Record<string, number> } | null
        return { public_id: store.publicId, name: store.nama,
          products: String(profile.produk_bukti).split('|'),
          annotated_strengths: summary?.strengths || [], annotated_cautions: summary?.cautions || [],
          nlp_aspects: nlp?.aspectCounts || {} }
      }),
    }, requestId, signal)
    if (Array.isArray(result.selected_ids) && result.selected_ids.length >= 1
      && result.selected_ids.length <= 5 && new Set(result.selected_ids).size === result.selected_ids.length
      && result.selected_ids.every(id => selected.some(store => store.publicId === id))) {
      ordered = result.selected_ids.map(id => selected.find(store => store.publicId === id)!)
    }
  } catch {
    // A sourced candidate list stays usable when the narrative provider is unavailable.
  }
  const number = new Intl.NumberFormat('id-ID')
  if (compact) {
    const rated = [...selected].filter(store => store.ratingPublik !== null).sort(
      (a, b) => Number(b.ratingPublik) - Number(a.ratingPublik)
        || Number(b.jumlahPenilaian ?? 0) - Number(a.jumlahPenilaian ?? 0),
    )
    const store = rated[0] ?? ordered[0]
    const rating = store.ratingPublik === null ? 'rating belum tersedia'
      : number.format(Number(store.ratingPublik)) + '/5'
        + (store.jumlahPenilaian == null ? '' : ', ' + number.format(Number(store.jumlahPenilaian)) + ' penilaian')
    return { supplierId: store.id, label: store.nama + ' (kandidat publik, ' + rating + ')' }
  }
  const sources: string[] = []
  const listings = ordered.map((store, index) => {
      const profile = store.profilPublik as Record<string, unknown>
      const summary = store.llmRingkasan as { strengths?: string[]; cautions?: string[] } | null
      const products = String(profile.produk_bukti || '').split('|').join(', ')
      const rating = store.ratingPublik !== null
        ? number.format(Number(store.ratingPublik)) + '/5'
          + (store.jumlahPenilaian == null ? '' : ' (' + number.format(store.jumlahPenilaian) + ' entri)')
          + (store.tanggalAkses ? ', diakses ' + store.tanggalAkses.toISOString().slice(0, 10) : '')
        : 'Rating belum tersedia'
      const position = index + 1
      if (store.linkToko) sources.push(position + '. Profil — ' + store.linkToko)
      if (store.urlRating && store.urlRating !== store.linkToko) {
        sources.push(position + '. Rating — ' + store.urlRating)
      }
      return [
        position + '. ' + store.nama,
        products ? '   Produk — ' + products : null,
        '   ' + rating,
        summary?.strengths?.length ? '   Ulasan positif — ' + summary.strengths.join(', ') : null,
        summary?.cautions?.length ? '   Keluhan — ' + summary.cautions.join(', ') : null,
      ].filter(Boolean).join('\n')
  })
  return '\n\nKandidat dari direktori publik\n\n' + listings.join('\n\n')
    + '\n\nRating dicatat saat sumber diakses. Konfirmasi harga dan ketersediaan ke toko.'
    + (sources.length ? '\n\nSumber\n' + sources.join('\n') : '')
}

export async function recommendCartSupplier(materialName: string, materialId: number | null, requestId: string, signal: AbortSignal) {
  const candidate = await publicCandidates(materialName, requestId, signal, true)
  if (candidate || materialId === null) return candidate
  const link = await prisma.bahanToko.findFirst({
    where: { bahanId: materialId }, orderBy: [{ Toko: { nama: 'asc' } }, { tokoId: 'asc' }],
    select: { Toko: { select: { id: true, nama: true } } },
  })
  return link ? { supplierId: link.Toko.id, label: link.Toko.nama + ' (supplier terdaftar, rating belum tersedia)' } : null
}
