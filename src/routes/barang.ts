
import { Router } from 'express'
import Joi from 'joi'
import { prisma } from '../prisma.ts'
import { allowRoles, requireAuth } from '../auth.ts'
import { HttpError, parsePositiveInt, validateBody } from '../http.ts'

const tokoIdsSchema = Joi.array().items(Joi.number().integer().positive()).min(1).required()

const createBarangSchema = Joi.object<{
  nama: string
  jenis: string
  stock: number
  min_stok: number
  satuan: string
  toko_ids: number[]
}>({
  nama: Joi.string().trim().required(),
  jenis: Joi.string().trim().required(),
  stock: Joi.number().min(0).required(),
  min_stok: Joi.number().greater(0).required(),
  satuan: Joi.string().trim().required(),
  toko_ids: tokoIdsSchema,
})

const replaceTokoSchema = Joi.object<{ toko_ids: number[] }>({
  toko_ids: tokoIdsSchema,
})

// Mengambil bahan baku aktif beserta daftar toko pemasoknya
async function listBarangWithToko(id?: number) {
  const rows = await prisma.bahanBaku.findMany({
    where: { aktif: true, ...(id !== undefined ? { id } : {}) },
    orderBy: { id: 'asc' },
    include: {
      BahanToko: {
        where: { Toko: { status: true } },
        include: {
          Toko: true,
        },
      },
    },
  })

  return rows.map(b => ({
    id: b.id,
    nama: b.nama,
    jenis: b.jenis,
    stock: Number(b.stokTotal),
    min_stok: Number(b.stokMinimum),
    satuan: b.satuan,
    toko: b.BahanToko
      .map(link => ({
        id: link.Toko.id,
        nama: link.Toko.nama,
        harga: link.harga !== null ? Number(link.harga) : null,
      }))
      .sort((a, b) => a.nama.localeCompare(b.nama)),
  }))
}

async function validateTokoExists(tokoIds: number[]) {
  const toko = await prisma.toko.findMany({
    where: {
      id: { in: tokoIds }, status: true,
    },
    select: { id: true },
  })

  if (toko.length !== tokoIds.length) {
    throw new HttpError(400, 'Salah satu ID toko tidak ditemukan')
  }
}

export const barangRouter = Router()

barangRouter.use(requireAuth)

// GET /api/barang (ringkas, tanpa daftar toko; gunakan GET /api/barang/:id untuk detail)
barangRouter.get('/', async (_req, res) => {
  const rows = await prisma.bahanBaku.findMany({
    where: { aktif: true },
    orderBy: { id: 'asc' },
    select: {
      id: true,
      nama: true,
      jenis: true,
      stokTotal: true,
      stokMinimum: true,
      satuan: true,
    },
  })
  res.json(
    rows.map(b => ({
      id: b.id,
      nama: b.nama,
      jenis: b.jenis,
      stock: Number(b.stokTotal),
      min_stok: Number(b.stokMinimum),
      satuan: b.satuan,
    }))
  )
})

// GET /api/barang/:id
barangRouter.get('/:id', async (req, res) => {
  const idBarang = parsePositiveInt(req.params.id, 'ID barang')
  const [item] = await listBarangWithToko(idBarang)

  if (!item) {
    throw new HttpError(404, 'Barang tidak ditemukan')
  }

  res.json(item)
})

// GET /api/barang/:id/toko/:tokoId/harga
barangRouter.get('/:id/toko/:tokoId/harga', async (req, res) => {
  const idBarang = parsePositiveInt(req.params.id, 'ID barang')
  const idToko = parsePositiveInt(req.params.tokoId, 'ID toko')

  const [bahan, toko, bahanToko] = await Promise.all([
    prisma.bahanBaku.findFirst({
      where: { id: idBarang, aktif: true },
      select: { id: true, nama: true, satuan: true },
    }),
    prisma.toko.findFirst({
      where: { id: idToko, status: true },
      select: { id: true, nama: true },
    }),
    prisma.bahanToko.findUnique({
      where: { bahanId_tokoId: { bahanId: idBarang, tokoId: idToko } },
      select: { harga: true },
    }),
  ])

  if (!bahan) throw new HttpError(404, 'Barang tidak ditemukan')
  if (!toko) throw new HttpError(404, 'Toko tidak ditemukan')

  res.json({
    id_barang: bahan.id,
    nama_barang: bahan.nama,
    satuan: bahan.satuan,
    id_toko: toko.id,
    nama_toko: toko.nama,
    harga: bahanToko?.harga !== null && bahanToko?.harga !== undefined ? Number(bahanToko.harga) : null,
  })
})

// POST /api/barang
barangRouter.post('/', allowRoles('MANAJEMEN'), async (req, res) => {
  const { nama, jenis, stock, min_stok: minStok, satuan, toko_ids } = validateBody(req, createBarangSchema)
  const tokoIds = [...new Set(toko_ids)]

  await validateTokoExists(tokoIds)

  const created = await prisma.$transaction(async tx => {
    const bahan = await tx.bahanBaku.create({
      data: {
        nama,
        jenis,
        stokTotal: stock,
        stokMinimum: minStok,
        satuan,
      },
    })

    await tx.bahanToko.createMany({
      data: tokoIds.map(tokoId => ({
        bahanId: bahan.id,
        tokoId,
      })),
    })

    return bahan
  })

  const result = (await listBarangWithToko()).find(
    b => b.id === created.id
  )

  res.status(201).json(result)
})

// PUT /api/barang/:id/toko
// Mengganti seluruh daftar toko pemasok bahan baku
barangRouter.put('/:id/toko', allowRoles('MANAJEMEN'), async (req, res) => {
  const idBarang = parsePositiveInt(req.params.id, 'ID barang')
  const { toko_ids } = validateBody(req, replaceTokoSchema)
  const tokoIds = [...new Set(toko_ids)]

  const bahan = await prisma.bahanBaku.findFirst({
    where: { id: idBarang, aktif: true },
    select: { id: true },
  })

  if (!bahan) {
    throw new HttpError(404, 'Barang tidak ditemukan')
  }

  await validateTokoExists(tokoIds)

  await prisma.$transaction(async tx => {
    await tx.bahanToko.deleteMany({
      where: { bahanId: idBarang },
    })

    await tx.bahanToko.createMany({
      data: tokoIds.map(tokoId => ({
        bahanId: idBarang,
        tokoId,
      })),
    })
  })

  const updated = (await listBarangWithToko()).find(
    b => b.id === idBarang
  )

  res.json(updated)
})

// DELETE /api/barang/:id (soft-delete via flag aktif=false)
barangRouter.delete('/:id', allowRoles('MANAJEMEN'), async (req, res) => {
  const idBarang = parsePositiveInt(req.params.id, 'ID barang')

  const bahan = await prisma.bahanBaku.findFirst({
    where: { id: idBarang, aktif: true },
    select: { id: true },
  })

  if (!bahan) {
    throw new HttpError(404, 'Barang tidak ditemukan')
  }

  await prisma.bahanBaku.update({
    where: { id: idBarang },
    data: { aktif: false },
  })

  res.json({ ok: true, id: idBarang, aktif: false })
})
