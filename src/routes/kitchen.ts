import { Router } from 'express'
import Joi from 'joi'
import { prisma } from '../prisma.ts'
import { allowRoles, requireAuth } from '../auth.ts'
import type { AuthUser } from '../auth.ts'
import { HttpError, validateBody } from '../http.ts'

const kitchenUsageSchema = Joi.object<{
  tanggal?: string
  catatan: string
  items: { id_barang: number; jumlah: number }[]
}>({
  tanggal: Joi.string().trim().pattern(/^\d{4}-\d{2}-\d{2}$/).optional(),
  catatan: Joi.string().trim().allow('').default('Pemakaian dapur'),
  items: Joi.array().items(
    Joi.object({
      id_barang: Joi.number().integer().positive().required(),
      jumlah: Joi.number().greater(0).required(),
    })
  ).min(1).required(),
})

export async function listBarangDigunakan() {
  const rows = await prisma.pengambilan.findMany({
    orderBy: { id: 'desc' },
    include: { BahanBaku: true },
  })
  return rows.map(r => {
    const qty = Number(r.dariStokBiasa) + Number(r.dariSisa)
    const leftover = Number(r.jumlahSisa ?? 0)
    return {
      id: r.id,
      tanggal: r.tanggal.toISOString().slice(0, 10),
      status: r.status === 'CLOSED' ? 'closed' : 'open',
      catatan: '',
      items: [
        {
          id_barang: r.bahanId,
          nama_barang: r.BahanBaku.nama,
          satuan: r.BahanBaku.satuan,
          carryover_kemarin: Number(r.dariSisa),
          diambil_gudang: Number(r.dariStokBiasa),
          sisa_akhir_hari: leftover,
          jumlah: r.status === 'CLOSED' ? Math.max(qty - leftover, 0) : qty,
        },
      ],
    }
  })
}

export const kitchenRouter = Router()

kitchenRouter.use(requireAuth, allowRoles('KOKI', 'MANAJEMEN'))

kitchenRouter.get('/', async (_req, res) => {
  res.json(await listBarangDigunakan())
})

kitchenRouter.post('/', async (req, res) => {
  const userId = (res.locals.authUser as AuthUser).id
  const body = validateBody(req, kitchenUsageSchema)
  const tanggal = body.tanggal ? new Date(`${body.tanggal}T00:00:00.000Z`) : new Date()
  const catatan = body.catatan || 'Pemakaian dapur'
  const items = body.items

  const firstId = await prisma.$transaction(async tx => {
    let createdId = 0
    for (const item of items) {
      const row = await tx.bahanBaku.findFirst({ where: { id: item.id_barang, aktif: true } })
      if (!row) throw new HttpError(404, `Barang dengan ID ${item.id_barang} tidak ditemukan`)
      const stok = Number(row.stokTotal)
      if (stok < item.jumlah) {
        throw new HttpError(
          400,
          `Stok ${row.nama} tidak cukup (tersisa ${stok} ${row.satuan}, diminta ${item.jumlah} ${row.satuan})`
        )
      }
      const rec = await tx.pengambilan.create({
        data: {
          bahanId: item.id_barang,
          userId,
          tanggal,
          dariStokBiasa: item.jumlah,
          status: 'OPEN',
        },
      })
      if (!createdId) createdId = rec.id
      await tx.bahanBaku.update({
        where: { id: item.id_barang },
        data: { stokTotal: { decrement: item.jumlah } },
      })
      await tx.stockMovement.create({
        data: { bahanId: item.id_barang, userId, tipe: 'OUT', jumlah: item.jumlah, catatan },
      })
    }
    return createdId
  })

  const all = await listBarangDigunakan()
  res.status(201).json(all.find(d => d.id === firstId))
})
