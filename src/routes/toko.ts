import { Router } from 'express'
import Joi from 'joi'
import { prisma } from '../prisma.ts'
import { allowRoles, requireAuth } from '../auth.ts'
import { HttpError, parsePositiveInt, validateBody } from '../http.ts'

const tokoSchema = Joi.object<{ nama: string; alamat: string | null; linkToko: string | null }>({
  nama: Joi.string().trim().required(),
  alamat: Joi.string().trim().allow('', null).default(null),
  linkToko: Joi.string().trim().allow('', null).default(null),
})

const linkBarangSchema = Joi.object<{ id_barang: number }>({
  id_barang: Joi.number().integer().positive().required(),
})

function normalizeToko(body: { nama: string; alamat: string | null; linkToko: string | null }) {
  return {
    nama: body.nama,
    alamat: body.alamat || null,
    linkToko: body.linkToko || null,
  }
}

export const tokoRouter = Router()

// Stable frontend contract. AI evidence belongs to /api/ai/kandidat-supplier.
const tokoSelect = { id: true, nama: true, alamat: true, linkToko: true } as const

tokoRouter.use(requireAuth)

// GET /api/toko
tokoRouter.get('/', async (_req, res) => {
  const rows = await prisma.toko.findMany({
    where: { publicId: null },
    orderBy: { id: 'asc' },
    select: tokoSelect,
  })
  res.json(rows)
})

// POST /api/toko
tokoRouter.post('/', allowRoles('MANAJEMEN'), async (req, res) => {
  const data = normalizeToko(validateBody(req, tokoSchema))
  const created = await prisma.toko.create({ data, select: tokoSelect })
  res.status(201).json(created)
})

// PUT /api/toko/:id
tokoRouter.put('/:id', allowRoles('MANAJEMEN'), async (req, res) => {
  const id = parsePositiveInt(req.params.id, 'ID toko')
  const data = normalizeToko(validateBody(req, tokoSchema))

  const exists = await prisma.toko.findFirst({ where: { id, publicId: null } })
  if (!exists) {
    throw new HttpError(404, 'Toko tidak ditemukan')
  }

  const updated = await prisma.toko.update({
    where: { id },
    data,
    select: tokoSelect,
  })

  res.json(updated)
})

// POST /api/toko/:id/barang
tokoRouter.post('/:id/barang', allowRoles('MANAJEMEN'), async (req, res) => {
  const idToko = parsePositiveInt(req.params.id, 'ID toko')
  const { id_barang: idBarang } = validateBody(req, linkBarangSchema)

  const [toko, bahan] = await Promise.all([
    prisma.toko.findFirst({ where: { id: idToko, publicId: null } }),
    prisma.bahanBaku.findFirst({ where: { id: idBarang, aktif: true } }),
  ])

  if (!toko) throw new HttpError(404, 'Toko tidak ditemukan')
  if (!bahan) throw new HttpError(404, 'Bahan baku tidak ditemukan')

  await prisma.bahanToko.createMany({
    data: [{ tokoId: idToko, bahanId: idBarang }],
    skipDuplicates: true,
  })

  res.status(201).json({
    id_barang: idBarang,
    id_toko: idToko,
  })
})

// DELETE /api/toko/:id/barang/:barangId
tokoRouter.delete('/:id/barang/:barangId', allowRoles('MANAJEMEN'), async (req, res) => {
  const idToko = parsePositiveInt(req.params.id, 'ID toko')
  const idBarang = parsePositiveInt(req.params.barangId, 'ID barang')

  const toko = await prisma.toko.findFirst({ where: { id: idToko, publicId: null }, select: { id: true } })
  if (!toko) throw new HttpError(404, 'Toko tidak ditemukan')

  await prisma.bahanToko.deleteMany({
    where: {
      tokoId: idToko,
      bahanId: idBarang,
    },
  })

  res.json({ ok: true })
})
