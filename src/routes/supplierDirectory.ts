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

export async function publicCandidates(message: string, requestId: string, signal: AbortSignal): Promise<string> {
  const terms = productCategory(message)
  if (!terms[0]) return ''
  const stores = await prisma.toko.findMany({
    where: { publicId: { not: null } }, orderBy: { publicId: 'asc' },
  })
  const selected = stores.filter(store => {
    const profile = store.profilPublik as Record<string, unknown> | null
    const products = String(profile?.produk_bukti || '').toLowerCase()
    return terms.some(term => products.includes(term))
      || store.nama.toLowerCase().includes(message.toLowerCase())
  }).slice(0, 10)
  if (!selected.length) return ''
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
  return '\n\nKandidat usaha dari sumber publik. Harga dan ketersediaan perlu konfirmasi.'
    + '\n'
    + ordered.map(store => {
      const profile = store.profilPublik as Record<string, unknown>
      const nlp = store.nlpRingkasan as Record<string, unknown> | null
      const summary = store.llmRingkasan as { strengths?: string[]; cautions?: string[] } | null
      const rating = store.ratingPublik !== null
        ? 'Rating snapshot sumber ' + store.ratingPublik + '/5 (' + store.jumlahPenilaian
          + ' entri), diakses ' + store.tanggalAkses?.toISOString().slice(0, 10)
        : 'Rating belum tersedia'
      return '• ' + store.nama + ' — ' + profile.produk_bukti + '\n  ' + rating
        + (nlp?.annotationCount ? '\n  NLP eksperimen pada ' + nlp.annotationCount
          + ' anotasi parafrasa. Aspek positif teranotasi: ' + (summary?.strengths?.join(', ') || 'belum terpilih')
          + (summary?.cautions?.length ? '. Catatan negatif teranotasi: ' + summary.cautions.join(', ') : '') : '')
        + '\n  Sumber profil: ' + store.linkToko
        + (store.urlRating && store.urlRating !== store.linkToko ? '\n  Sumber rating: ' + store.urlRating : '')
    }).join('\n')
}
