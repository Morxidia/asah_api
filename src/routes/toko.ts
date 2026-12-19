import { Router } from 'express'
import Joi from 'joi'
import { prisma } from '../prisma.ts'
import { allowRoles, requireAuth } from '../auth.ts'
import { HttpError, parsePositiveInt, validateBody } from '../http.ts'

type TokoInput = { nama: string; jenis: string; telp: string; status: boolean }
const tokoSchema = Joi.object<TokoInput>({
  nama: Joi.string().trim().required(),
  jenis: Joi.string().trim().default('SUPPLIER'),
  telp: Joi.string().trim().allow('').default(''),
  status: Joi.boolean().strict().default(true),
})
const tokoUpdateSchema = Joi.object({
  nama: Joi.string().trim(), jenis: Joi.string().trim(),
  telp: Joi.string().trim().allow(''), status: Joi.boolean().strict(),
}).min(1)

const linkBarangSchema = Joi.object<{ id_barang: number }>({
  id_barang: Joi.number().integer().positive().required(),
})

export const tokoRouter = Router()

// Stable frontend contract. AI evidence belongs to /api/ai/toko.
const tokoSelect = {
  id: true,
  nama: true,
  jenis: true,
  telp: true,
  status: true,
  created_at: true,
  ai: { select: { alamat: true } },
} as const

function formatToko<T extends { ai: { alamat: string | null } | null }>(row: T) {
  const { ai, ...rest } = row
  return { ...rest, alamat: ai?.alamat ?? null }
}

tokoRouter.use(requireAuth)

// GET /api/toko
tokoRouter.get('/', async (_req, res) => {
  const rows = await prisma.toko.findMany({
    orderBy: { id: 'asc' },
    select: tokoSelect,
  })
  res.json(rows.map(formatToko))
})

// POST /api/toko
tokoRouter.post('/', allowRoles('MANAJEMEN'), async (req, res) => {
  const data = validateBody(req, tokoSchema)
  const created = await prisma.toko.create({ data, select: tokoSelect })
  res.status(201).json(formatToko(created))
})

// PUT /api/toko/:id
tokoRouter.put('/:id', allowRoles('MANAJEMEN'), async (req, res) => {
  const id = parsePositiveInt(req.params.id, 'ID toko')
  const data = validateBody(req, tokoUpdateSchema)

  const exists = await prisma.toko.findFirst({ where: { id } })
  if (!exists) {
    throw new HttpError(404, 'Toko tidak ditemukan')
  }

  const updated = await prisma.toko.update({
    where: { id },
    data,
    select: tokoSelect,
  })

  res.json(formatToko(updated))
})

// POST /api/toko/:id/barang
tokoRouter.post('/:id/barang', allowRoles('MANAJEMEN'), async (req, res) => {
  const idToko = parsePositiveInt(req.params.id, 'ID toko')
  const { id_barang: idBarang } = validateBody(req, linkBarangSchema)

  const [toko, bahan] = await Promise.all([
    prisma.toko.findFirst({ where: { id: idToko, status: true } }),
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

  const toko = await prisma.toko.findFirst({ where: { id: idToko, status: true }, select: { id: true } })
  if (!toko) throw new HttpError(404, 'Toko tidak ditemukan')

  await prisma.bahanToko.deleteMany({
    where: {
      tokoId: idToko,
      bahanId: idBarang,
    },
  })

  res.json({ ok: true })
})
