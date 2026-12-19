// Vocabulary normalization only. Intent, missing details and references go to AE.
// Never replace digits, infer quantities, or translate store names returned by the DB.
export function normalizeChatInput(message: string): string {
  const terms: [RegExp, string][] = [
    [/\bgoat meat\b/giu, 'daging kambing'], [/\bchicken(?: meat)?\b/giu, 'ayam'],
    [/\bnutmeg\b/giu, 'pala biji'], [/\bcumin\b/giu, 'jintan putih'],
    [/\bbasmati rice\b/giu, 'beras basmati'], [/\brice\b/giu, 'beras'],
    [/\bkilograms?\b/giu, 'kg'], [/\bgrams?\b/giu, 'g'],
  ]
  // A supplier after "from/dari" is an identifier, not a translation target.
  const split = message.search(/\s(?:from|dari)\s/iu)
  let head = split < 0 ? message : message.slice(0, split)
  const tail = split < 0 ? '' : message.slice(split)
  for (const [pattern, replacement] of terms) head = head.replace(pattern, replacement)
  return head + tail
}

export function replyLanguage(message: string, previous: 'id' | 'en' = 'id'): 'id' | 'en' {
  if (/\b(?:english|in english)\b/iu.test(message)) return 'en'
  if (/\b(?:bahasa indonesia|indo|saya|aku|gw|gue|tolong|mau|beli|berapa|stok|yang|dong|aja)\b/iu.test(message)) return 'id'
  if (/\b(?:available|ingredients|hello|hi|please|can you|could you|i want|i need|buy|add|remove|show|thanks|thank you|recommend|recommendations|send|approve|reject|stock|cart|chicken|rice)\b/iu.test(message)) return 'en'
  return previous
}

export function localizeReply(text: string, language: 'id' | 'en'): string {
  if (language !== 'en' || /Pratinjau|Konfirmasi Telegram/.test(text)) return text
  const phrases: [string, string][] = [
    ['Halo! Saya bisa cek stok aktual, cari supplier, atau bantu buat draft belanja.', 'Hi! I can check stock, help find suppliers, or put together your shopping list. What do you need?'],
    ['Siap, sudah masuk keranjang.', 'Got it — added to your cart.'],
    ['Semua bahan ditambahkan.', 'All items have been added.'],
    ['Baru ditambahkan', 'Just added'],
    ['supplier yang sesuai belum ditemukan', 'no matching supplier found yet'],
    ['belum ada supplier operasional yang cocok', 'no matching operational supplier yet'],
    ['supplier operasional', 'operational supplier'],
    ['toko demo', 'demo supplier'],
    ['rating bersumber belum tersedia', 'no sourced rating yet'],
    ['supplier terdaftar, rating belum tersedia', 'registered supplier, no rating yet'],
    ['Persetujuan pengajuan dilakukan Manajemen.', 'Only management can approve this request.'],
    ['Bisa jelaskan bahan, menu, atau kebutuhan belanja yang ingin dibantu?', 'What ingredient, dish or shopping task can I help with?'],
    ['Jumlah diperbarui.', 'Quantity updated.'], ['Bahan dihapus.', 'Item removed.'],
    ['Keranjang belanja', 'Your shopping cart'], ['Keranjang masih kosong.', 'Your cart is empty. What would you like to buy?'],
    ['Mau beli dari toko mana? Kalau belum punya pilihan, minta rekomendasi toko.', 'Do you have a supplier in mind? I can recommend one for each item.'],
    ['Supplier rekomendasi sudah dipilih.', 'Your recommended suppliers have been selected.'],
    ['Rekomendasi toko untuk keranjang', 'Suggested suppliers for your cart'],
    ['Balas “Pakai rekomendasi aja” untuk memilih toko yang disarankan, atau sebutkan pilihanmu per bahan.', 'Say “use your recommendations” to select these suppliers, or tell me your choice for each item.'],
    ['Mau tambah bahan apa? Sebutkan nama, jumlah, dan satuannya.', 'What would you like to buy? You can start with just the ingredient name.'],
    ['Stok database latihan lokal', 'Local practice inventory'], ['Stok aktual', 'Current inventory'],
    ['Tidak ada bahan dengan stok di atas batas minimum.', 'No ingredients are above their minimum stock level.'],
    ['Tidak ada bahan dengan stok nol.', 'No ingredients are out of stock.'],
    ['Saya membantu pengadaan bahan, stok, resep, dan supplier restoran.', 'I can help with restaurant ingredients, stock, recipes and suppliers. What do you need for the kitchen?'],
  ]
  for (const [source, target] of phrases) text = text.replaceAll(source, target)
  return text.replace(/^Draft belanja #(\d+) sudah diajukan ke Manajemen\..*Status PENDING\..*$/u,'Shopping request #$1 is waiting for management approval. Management must approve and confirm before it goes to Telegram.')
    .replaceAll(' — stok ', ' — in stock: ')
    .replace(/Total (\d+) item di keranjang\. Ketik “lihat keranjang” untuk rincian lengkap\./gu,
      'Your cart has $1 item(s). Say “show my cart” for the full list.')
    .replace(/Mau beli (.+?) berapa (.+?)\?/gu, 'How much $1 would you like, in $2?')
    .replace('Mau yang mana?', 'Which one do you mean?')
    .replace('Sebutkan bahan dan jumlahnya.', 'Tell me the ingredient and quantity.')
}

type ShoppingLine = { materialName: string; quantity: unknown; unit: string; supplierName?: string | null; materialId?: number | null }
export function shoppingTelegram(items: ShoppingLine[], requestId?: number): string {
  const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })
  const lines = items.map((item, index) => `${index + 1}. ${item.materialName} — ${number.format(Number(String(item.quantity)))} ${item.unit}\n   Toko: ${item.supplierName || 'belum dipilih; mohon konfirmasi sebelum membeli'}`)
  return [requestId ? `Belanja dapur · Pengajuan Koki #${requestId}` : 'Rencana belanja dapur',
    requestId ? 'Pengajuan ini sudah disetujui Manajemen.' : 'Daftar belanja disiapkan oleh Manajemen.',
    'Halo tim, mohon bantu menyiapkan pembelian berikut:', lines.join('\n\n'),
    ...(items.some(item => item.materialId === null) ? ['Ada bahan yang belum cocok dengan master. Mohon periksa nama dan satuannya terlebih dahulu.'] : []),
    'Mohon cek harga dan ketersediaan ke toko. Jika ada perubahan jumlah atau pengganti bahan, kabari Manajemen sebelum membeli.',
    'Setelah barang diterima, catat di menu Barang Masuk. Pesan ini belum mengubah stok. Terima kasih!'].join('\n\n')
}
