import { timingSafeEqual } from 'node:crypto'
import { Router } from 'express'
import type { Request, Response, NextFunction } from 'express'
import { prisma } from '../prisma.ts'
import { HttpError } from '../http.ts'

export const aiSupplierRouter = Router()

function requireAiKey(req: Request, _res: Response, next: NextFunction) {
  const configured = process.env.AI_SUPPLIER_API_KEY
  const supplied = req.headers['x-api-key']
  if (!configured) return next(new HttpError(503, 'Layanan kandidat supplier belum dikonfigurasi'))
  if (typeof supplied !== 'string') return next(new HttpError(401, 'API key AI tidak valid'))
  const a = Buffer.from(supplied)
  const b = Buffer.from(configured)
  if (!a.length || a.length !== b.length || !timingSafeEqual(a, b)) {
    return next(new HttpError(401, 'API key AI tidak valid'))
  }
  next()
}

aiSupplierRouter.use(requireAiKey)

function present(row: any) {
  const profile = row.profilPublik && typeof row.profilPublik === 'object' ? row.profilPublik : {}
  return {
    publicId: row.publicId,
    nama: row.nama,
    alamat: row.alamat,
    wilayah: profile.kabupaten_kota ?? null,
    produkBukti: String(profile.produk_bukti ?? '').split('|').filter(Boolean),
    urlProfil: row.linkToko,
    rating: row.ratingPublik === null ? null : Number(row.ratingPublik),
    jumlahPenilaian: row.jumlahPenilaian,
    urlRating: row.urlRating,
    tanggalAkses: row.tanggalAkses,
    statusRating: profile.status_rating ?? null,
    catatanVerifikasi: profile.catatan_verifikasi ?? null,
    statusVerifikasi: row.statusVerifikasi,
    nlpRingkasan: row.nlpRingkasan,
    llmRingkasan: row.llmRingkasan,
  }
}

aiSupplierRouter.get('/', async (req, res) => {
  const limit = Number(req.query.limit ?? 25)
  const offset = Number(req.query.offset ?? 0)
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0) {
    throw new HttpError(400, 'Paginasi tidak valid')
  }
  const rows = await prisma.kandidatSupplierPublik.findMany({ orderBy: { publicId: 'asc' }, skip: offset, take: limit })
  res.json({ items: rows.map(present), limit, offset })
})

aiSupplierRouter.get('/:publicId', async (req, res) => {
  const row = await prisma.kandidatSupplierPublik.findUnique({
    where: { publicId: req.params.publicId }, include: { ulasan: true },
  })
  if (!row) throw new HttpError(404, 'Kandidat supplier tidak ditemukan')
  res.json({ ...present(row), ulasan: row.ulasan.map(review => ({
    id: review.id, sourceUrl: review.sourceUrl, textKind: review.textKind,
    text: review.text, annotatedAspect: review.annotatedAspect,
    annotatedSentiment: review.annotatedSentiment, nlpPrediction: review.nlpPrediction,
  })) })
})
