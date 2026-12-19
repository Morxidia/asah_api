import { timingSafeEqual } from 'node:crypto'
import { Router } from 'express'
import type { Request, Response, NextFunction } from 'express'
import { prisma } from '../prisma.ts'
import { HttpError, parsePositiveInt } from '../http.ts'
import { operationalSuppliers } from './supplierDirectory.ts'

export const aiSupplierRouter = Router()
function requireAiKey(req: Request, _res: Response, next: NextFunction) {
  const key = process.env.AI_SUPPLIER_API_KEY
  const header = req.headers['x-api-key']
  if (!key) return next(new HttpError(503, 'Layanan AI belum dikonfigurasi'))
  if (typeof header !== 'string') return next(new HttpError(401, 'API key AI tidak valid'))
  const a = Buffer.from(header), b = Buffer.from(key)
  if (!a.length || a.length !== b.length || !timingSafeEqual(a, b)) return next(new HttpError(401, 'API key AI tidak valid'))
  next()
}
aiSupplierRouter.use(requireAiKey)
const include = { toko: true, ulasan: true } as const
function present(row: any) {
  const profile = row.profilPublik ?? {}
  return {
    id: row.id, tokoId: row.tokoId, publicId: row.publicId,
    nama: row.toko.nama, jenis: row.toko.jenis, status: row.toko.status,
    alamat: row.alamat, linkToko: row.linkToko, profilPublik: row.profilPublik,
    ratingPublik: row.ratingPublik === null ? null : Number(row.ratingPublik),
    jumlahPenilaian: row.jumlahPenilaian, urlRating: row.urlRating,
    tanggalAkses: row.tanggalAkses, statusVerifikasi: row.statusVerifikasi,
    nlpRingkasan: row.nlpRingkasan, llmRingkasan: row.llmRingkasan,
    produkBukti: String(profile.produk_bukti ?? '').split('|').filter(Boolean),
    ulasan: row.ulasan.map((r: any) => ({ ...r, ratingUlasan: r.ratingUlasan === null ? null : Number(r.ratingUlasan) })),
  }
}
aiSupplierRouter.get('/', async (req, res) => {
  const limit = Number(req.query.limit ?? 25), offset = Number(req.query.offset ?? 0)
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0) throw new HttpError(400, 'Paginasi tidak valid')
  const rows = await prisma.tokoAI.findMany({ orderBy: { tokoId: 'asc' }, skip: offset, take: limit, include })
  res.json({ items: rows.map(present), limit, offset })
})
aiSupplierRouter.get('/publik/:publicId', async (req, res) => {
  const row = await prisma.tokoAI.findUnique({ where: { publicId: req.params.publicId }, include })
  if (!row) throw new HttpError(404, 'Profil AI toko tidak ditemukan')
  res.json(present(row))
})
aiSupplierRouter.get('/rekomendasi', async (req, res) => {
  if (typeof req.query.bahanId !== 'string' || (req.query.limit !== undefined && typeof req.query.limit !== 'string')) {
    throw new HttpError(400, 'ID bahan dan limit harus berupa angka tunggal')
  }
  const bahanId = parsePositiveInt(req.query.bahanId, 'ID bahan')
  const limit = parsePositiveInt(req.query.limit ?? '3', 'Limit')
  if (bahanId > 2147483647 || limit > 10) throw new HttpError(400, 'ID bahan atau limit di luar rentang')
  const material = await prisma.bahanBaku.findFirst({
    where: { id: bahanId, aktif: true }, select: { id: true, nama: true, satuan: true },
  })
  if (!material) throw new HttpError(404, 'Bahan aktif tidak ditemukan')
  res.setHeader('Cache-Control', 'no-store')
  const items = await operationalSuppliers(material.id, limit)
  res.json({ material, items, dataLabel: items.some(item => item.verification === 'DS_DEMO')
    ? 'caller_context_and_synthetic_demo' : 'caller_context' })
})
aiSupplierRouter.get('/:tokoId', async (req, res) => {
  const row = await prisma.tokoAI.findUnique({ where: { tokoId: parsePositiveInt(req.params.tokoId, 'ID toko') }, include })
  if (!row) throw new HttpError(404, 'Profil AI toko tidak ditemukan')
  res.json(present(row))
})
