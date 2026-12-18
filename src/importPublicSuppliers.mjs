import { readFile } from 'node:fs/promises'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()
const payload = JSON.parse(await readFile(process.argv[2], 'utf8'))
const ids = new Set(payload.suppliers.map(row => row.id_toko))
if (ids.size !== 25 || payload.reviews.length !== 59) throw new Error('Dataset coverage invalid')
for (const row of payload.suppliers) {
  if (!/^JOG-\d+$/.test(row.id_toko) || !row.url_profil.startsWith('https://')) throw new Error('Invalid source')
  if (row.rating_5 && (!row.url_rating.startsWith('https://') || !(+row.rating_5 >= 1 && +row.rating_5 <= 5))) {
    throw new Error('Rating provenance invalid')
  }
}
for (const row of payload.reviews) {
  if (!ids.has(row.id_toko) || row.jenis_teks !== 'parafrasa_manual') throw new Error('Review provenance invalid')
}
try {
  await prisma.$transaction(async tx => {
    for (const row of payload.suppliers) {
      const reviews = payload.reviews.filter(review => review.id_toko === row.id_toko)
      const positive = reviews.filter(review => review.nlpPrediction.sentiment === 'positive').length
      const data = {
        alamat: row.alamat || null, linkToko: row.url_profil,
        profilPublik: row,
        ratingPublik: row.rating_5 ? Number(row.rating_5) : null,
        jumlahPenilaian: row.jumlah_entri_sumber ? Number(row.jumlah_entri_sumber) : null,
        urlRating: row.url_rating || null,
        tanggalAkses: new Date(row.tanggal_akses),
        statusVerifikasi: 'PUBLIC_CANDIDATE',
        nlpRingkasan: { annotationCount: reviews.length, positivePredictions: positive,
          negativePredictions: reviews.length - positive, status: 'experimental',
          dataKind: 'manual_paraphrases', transferSentimentMacroF1: 0.473,
          aspectCounts: Object.fromEntries(['harga', 'kualitas', 'pelayanan'].map(aspect =>
            [aspect, reviews.filter(review => review.nlpPrediction.aspects.includes(aspect)).length])),
        },
        llmRingkasan: row.llmRingkasan || { mode: 'unavailable' },
      }
      const existing = await tx.tokoAI.findUnique({ where: { publicId: row.id_toko }, include: { toko: true } })
      const toko = existing?.toko ?? await tx.toko.upsert({ where: { nama: row.nama_toko }, create: { nama: row.nama_toko, jenis: 'KANDIDAT_PUBLIK', status: false }, update: {} })
      const store = await tx.tokoAI.upsert({
        where: { publicId: row.id_toko }, create: { tokoId: toko.id, publicId: row.id_toko, ...data }, update: data,
      })
      for (const review of reviews) {
        const values = {
          tokoAiId: store.id, sourceUrl: review.url_sumber, sourceReviewRef: review.ref_ulasan,
          textKind: review.jenis_teks, teks: review.teks_anotasi,
          tanggalUlasan: review.tanggal_ulasan ? new Date(review.tanggal_ulasan) : null,
          tanggalAkses: new Date(review.tanggal_akses), annotatedAspect: review.aspek_utama,
          annotatedSentiment: review.sentimen_utama, hasilNlp: review.nlpPrediction,
        }
        await tx.ulasanToko.upsert({ where: { id: review.id_anotasi },
          create: { id: review.id_anotasi, ...values }, update: values })
      }
    }
  }, { timeout: 60000 })
  console.log(JSON.stringify({
    publicSuppliers: await prisma.tokoAI.count({ where: { publicId: { not: null } } }),
    sourcedRatings: await prisma.tokoAI.count({ where: { ratingPublik: { not: null } } }),
    annotations: await prisma.ulasanToko.count(),
  }))
} finally {
  await prisma.$disconnect()
}
