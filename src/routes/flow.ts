import { Router } from 'express'
import Joi from 'joi'
import { prisma } from '../prisma.ts'
import { allowRoles, requireAuth } from '../auth.ts'
import type { AuthUser } from '../auth.ts'
import { HttpError, parsePositiveInt, validateBody } from '../http.ts'

type FlowRawItem = {
  id_barang: number
  id_toko?: number | null
  jumlah: number
  harga_dibayar?: number | ''
  estimasi_harga_satuan?: number | ''
}
type FlowInput = { id_barang: number; id_toko: number | null; jumlah: number; harga: number }

const flowItemSchema = Joi.object<FlowRawItem>({
  id_barang: Joi.number().integer().positive().required(),
  id_toko: Joi.number().integer().positive().allow(null).optional(),
  jumlah: Joi.number().greater(0).required(),
  harga_dibayar: Joi.number().min(0).allow('').optional(),
  estimasi_harga_satuan: Joi.number().min(0).allow('').optional(),
})

const pesananSchema = Joi.object<{
  id_toko?: number | null
  tanggal?: string
  catatan?: string
  items: FlowRawItem[]
}>({
  id_toko: Joi.number().integer().positive().allow(null).optional(),
  tanggal: Joi.string().trim().pattern(/^\d{4}-\d{2}-\d{2}$/).optional(),
  catatan: Joi.string().trim().allow('').optional(),
  items: Joi.array().items(flowItemSchema).min(1).required(),
})

const barangMasukSchema = Joi.object<{
  id_pesanan?: number | null
  id_toko?: number | null
  tanggal?: string
  catatan?: string
  items: FlowRawItem[]
}>({
  id_pesanan: Joi.number().integer().positive().allow(null).optional(),
  id_toko: Joi.number().integer().positive().allow(null).optional(),
  tanggal: Joi.string().trim().pattern(/^\d{4}-\d{2}-\d{2}$/).optional(),
  catatan: Joi.string().trim().allow('').optional(),
  items: Joi.array().items(flowItemSchema).min(1).required(),
})

type DbPesananStatus = 'draft' | 'ordered' | 'completed'

const pesananStatusSchema = Joi.object<{ status: DbPesananStatus }>({
  status: Joi.string()
    .valid('draft', 'ordered', 'completed')
    .required(),
})

export function assertCanChangePesananStatus(
  role: AuthUser['role'],
  current: DbPesananStatus,
  next: DbPesananStatus
): void {
  if (next === 'completed') {
    if (role !== 'LOGISTIK') {
      throw new HttpError(403, 'Hanya LOGISTIK yang dapat menandai pesanan selesai')
    }
    if (current !== 'ordered') {
      throw new HttpError(400, 'Hanya pesanan berstatus ordered yang dapat diselesaikan')
    }
    return
  }

  if (next === 'ordered') {
    if (role !== 'MANAJEMEN') {
      throw new HttpError(403, 'Hanya MANAJEMEN yang dapat mengubah pesanan ke ordered')
    }
    if (current !== 'draft') {
      throw new HttpError(400, 'Hanya pesanan draft yang dapat diubah ke ordered')
    }
    return
  }

  throw new HttpError(400, 'Status tidak dapat diubah kembali ke draft')
}

function mergeItems(raw: FlowRawItem[]): FlowInput[] {
  const merged = new Map<number, FlowInput>()
  for (const obj of raw) {
    const rawHarga = obj.harga_dibayar ?? obj.estimasi_harga_satuan
    const harga = typeof rawHarga === 'number' ? rawHarga : 0
    const prev = merged.get(obj.id_barang)
    merged.set(obj.id_barang, {
      id_barang: obj.id_barang,
      id_toko: obj.id_toko ?? prev?.id_toko ?? null,
      jumlah: (prev?.jumlah ?? 0) + obj.jumlah,
      harga: harga || (prev?.harga ?? 0),
    })
  }
  return [...merged.values()]
}

const parseDate = (raw?: string) =>
  raw ? new Date(`${raw}T00:00:00.000Z`) : new Date()

async function requireOperationalStores(ids: (number | null | undefined)[]) {
  const requested = [...new Set(ids.filter((id): id is number => id != null))]
  if (!requested.length) return
  const count = await prisma.toko.count({ where: { id: { in: requested }, publicId: null } })
  if (count !== requested.length) throw new HttpError(400, 'Pilih toko operasional yang terdaftar')
}

export async function listPesanan(id?: number) {
  const [orders, bahans, tokos] = await Promise.all([
    prisma.pesananBelanja.findMany({
      ...(id !== undefined ? { where: { id } } : {}),
      orderBy: { id: 'desc' },
      include: { PesananItem: true },
    }),
    prisma.bahanBaku.findMany({ select: { id: true, nama: true, satuan: true } }),
    prisma.toko.findMany({ select: { id: true, nama: true } }),
  ])
  const bahanMap = new Map(bahans.map(b => [b.id, b]))
  const tokoMap = new Map(tokos.map(t => [t.id, t.nama]))

  return orders.map(o => {
    const tokoSet = new Set(o.PesananItem.map(i => i.tokoId))
    const singleToko = tokoSet.size === 1 ? [...tokoSet][0] : null
    return {
      id: o.id,
      id_toko: singleToko,
      nama_toko: singleToko ? (tokoMap.get(singleToko) ?? '-') : 'Multi-toko',
      tanggal: o.tanggal.toISOString().slice(0, 10),
      status: o.status,
      estimasi_total: 0,
      catatan: o.teks,
      items: o.PesananItem.map(i => {
        const b = bahanMap.get(i.bahanId)
        return {
          id_barang: i.bahanId,
          id_toko: i.tokoId,
          nama_toko: tokoMap.get(i.tokoId) ?? null,
          nama_barang: b?.nama ?? `Bahan #${i.bahanId}`,
          satuan: b?.satuan ?? 'pcs',
          jumlah: Number(i.jumlah),
          estimasi_harga_satuan: 0,
          is_checked: i.isChecked,
        }
      }),
    }
  })
}

export async function listBarangMasuk(id?: number) {
  const rows = await prisma.restock.findMany({
    ...(id !== undefined ? { where: { id } } : {}),
    orderBy: { id: 'desc' },
    include: { RestockItem: { include: { BahanBaku: true, Toko: true } } },
  })
  return rows.map(r => ({
    id: r.id,
    id_pesanan: r.pesananId,
    tanggal: r.tanggal.toISOString().slice(0, 10),
    total_biaya: r.RestockItem.reduce((s, i) => s + Number(i.jumlah) * Number(i.harga ?? 0), 0),
    items: r.RestockItem.map(i => ({
      id_barang: i.bahanId,
      id_toko: i.tokoId ?? null,
      nama_toko: i.Toko?.nama ?? null,
      nama_barang: i.BahanBaku.nama,
      satuan: i.BahanBaku.satuan,
      jumlah: Number(i.jumlah),
      harga_dibayar: Number(i.harga ?? 0),
    })),
  }))
}

export const flowRouter = Router()

flowRouter.get('/pesanan', requireAuth, async (_req, res) => {
  res.json(await listPesanan())
})

flowRouter.get('/pesanan/:id', requireAuth, async (req, res) => {
  const id = parsePositiveInt(req.params.id, 'ID pesanan')
  const [order] = await listPesanan(id)
  if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan')
  res.json(order)
})

flowRouter.post('/pesanan', requireAuth, allowRoles('KOKI', 'MANAJEMEN'), async (req, res) => {
  const userId = (res.locals.authUser as AuthUser).id
  const body = validateBody(req, pesananSchema)
  const fallbackToko = body.id_toko ?? null
  const items = mergeItems(body.items)
  await requireOperationalStores([fallbackToko, ...items.map(item => item.id_toko)])
  const firstToko = (await prisma.toko.findFirst({ where: { publicId: null }, select: { id: true } }))?.id
  if (!firstToko && !fallbackToko && items.some(i => !i.id_toko)) {
    throw new HttpError(400, 'Tambahkan minimal satu toko terlebih dahulu')
  }

  const created = await prisma.$transaction(async tx =>
    tx.pesananBelanja.create({
      data: {
        userId,
        tanggal: parseDate(body.tanggal),
        teks: typeof body.catatan === 'string' && body.catatan.trim() ? body.catatan.trim() : 'Pesanan belanja',
        status: 'draft',
        PesananItem: {
          create: items.map(it => ({
            bahanId: it.id_barang,
            tokoId: it.id_toko ?? fallbackToko ?? firstToko!,
            jumlah: it.jumlah,
          })),
        },
      },
    })
  )
  const all = await listPesanan()
  res.status(201).json(all.find(p => p.id === created.id))
})

flowRouter.post('/pesanan/auto-low-stock', requireAuth, allowRoles('KOKI', 'MANAJEMEN'), async (_req, res) => {
  const userId = (res.locals.authUser as AuthUser).id
  const [bahans, firstToko] = await Promise.all([
    prisma.bahanBaku.findMany({ where: { aktif: true }, include: { BahanToko: { where: { Toko: { publicId: null } } } } }),
    prisma.toko.findFirst({ where: { publicId: null }, select: { id: true } }),
  ])
  const low = bahans.filter(b => Number(b.stokTotal) <= Number(b.stokMinimum))
  if (low.length === 0) throw new HttpError(400, 'Tidak ada barang dengan stok menipis')
  if (!firstToko && low.some(b => b.BahanToko.length === 0)) {
    throw new HttpError(400, 'Tambahkan minimal satu toko terlebih dahulu')
  }

  const created = await prisma.pesananBelanja.create({
    data: {
      userId,
      tanggal: new Date(),
      teks: 'Belanja otomatis dari stok menipis',
      status: 'draft',
      PesananItem: {
        create: low.map(b => ({
          bahanId: b.id,
          tokoId: b.BahanToko[0]?.tokoId ?? firstToko!.id,
          jumlah: Math.max(Math.ceil(Number(b.stokMinimum) - Number(b.stokTotal)), 1),
        })),
      },
    },
  })
  const all = await listPesanan()
  res.status(201).json(all.find(p => p.id === created.id))
})

flowRouter.patch('/pesanan/:id/items/:barangId/check', requireAuth, allowRoles('LOGISTIK'), async (req, res) => {
  const idPesanan = parsePositiveInt(req.params.id, 'ID pesanan')
  const idBarang = parsePositiveInt(req.params.barangId, 'ID barang')

  const item = await prisma.pesananItem.findFirst({
    where: {
      pesananId: idPesanan,
      bahanId: idBarang,
    },
    select: {
      id: true,
      isChecked: true,
    },
  })

  if (!item) {
    throw new HttpError(404, 'Item pesanan tidak ditemukan')
  }

  const updated = await prisma.pesananItem.update({
    where: { id: item.id },
    data: {
      isChecked: !item.isChecked,
    },
    select: {
      isChecked: true,
    },
  })

  res.json({
    is_checked: updated.isChecked,
  })
})

flowRouter.patch('/pesanan/:id/status', requireAuth, async (req, res) => {
  const authUser = res.locals.authUser as AuthUser
  const idPesanan = parsePositiveInt(req.params.id, 'ID pesanan')
  const { status: nextStatus } = validateBody(req, pesananStatusSchema)

  const exists = await prisma.pesananBelanja.findUnique({
    where: { id: idPesanan },
    select: { id: true, status: true },
  })
  if (!exists) throw new HttpError(404, 'Pesanan tidak ditemukan')

  assertCanChangePesananStatus(authUser.role, exists.status, nextStatus)

  await prisma.pesananBelanja.update({
    where: { id: idPesanan },
    data: { status: nextStatus },
  })

  const [updated] = await listPesanan(idPesanan)
  res.json(updated)
})

flowRouter.delete('/pesanan/:id', requireAuth, allowRoles('KOKI', 'MANAJEMEN'), async (req, res) => {
  const authUser = res.locals.authUser as AuthUser
  const idPesanan = parsePositiveInt(req.params.id, 'ID pesanan')
  const pesanan = await prisma.pesananBelanja.findUnique({
    where: { id: idPesanan },
    select: { id: true, status: true },
  })
  if (!pesanan) throw new HttpError(404, 'Pesanan tidak ditemukan')
  if (authUser.role === 'KOKI' && pesanan.status !== 'draft') {
    throw new HttpError(403, 'KOKI hanya dapat menghapus pesanan yang masih draft')
  }
  if (pesanan.status === 'completed') {
    throw new HttpError(400, 'Pesanan yang sudah selesai tidak dapat dihapus')
  }

  await prisma.$transaction(async tx => {
    await tx.pesananItem.deleteMany({ where: { pesananId: idPesanan } })
    await tx.pesananBelanja.delete({ where: { id: idPesanan } })
  })

  res.json({ ok: true, id: idPesanan })
})

flowRouter.get('/barang-masuk', requireAuth, allowRoles('LOGISTIK', 'MANAJEMEN'), async (_req, res) => {
  res.json(await listBarangMasuk())
})

flowRouter.post('/barang-masuk', requireAuth, allowRoles('LOGISTIK', 'MANAJEMEN'), async (req, res) => {
  const userId = (res.locals.authUser as AuthUser).id
  const body = validateBody(req, barangMasukSchema)
  const idPesanan = body.id_pesanan ?? null
  const fallbackToko = body.id_toko ?? null
  const items = mergeItems(body.items)
  await requireOperationalStores([fallbackToko, ...items.map(item => item.id_toko)])
  const firstToko = (await prisma.toko.findFirst({ where: { publicId: null }, select: { id: true } }))?.id
  const tanggal = parseDate(body.tanggal)
  const catatan = typeof body.catatan === 'string' ? body.catatan.trim() : 'Barang masuk'

  const restockId = await prisma.$transaction(async tx => {
    if (idPesanan !== null) {
      const upd = await tx.pesananBelanja.updateMany({
        where: { id: idPesanan, status: 'ordered' },
        data: { status: 'completed' },
      })
      if (upd.count === 0) throw new HttpError(400, 'Pesanan tidak ditemukan atau sudah selesai')
    }

    const resolvedItems = items.map(it => {
      const tId = it.id_toko ?? fallbackToko ?? firstToko
      if (!tId) throw new HttpError(400, 'Toko tidak ditemukan')
      return { ...it, tokoId: tId }
    })

    const restock = await tx.restock.create({
      data: {
        userId,
        pesananId: idPesanan,
        tanggal,
        RestockItem: {
          create: resolvedItems.map(g => ({
            bahanId: g.id_barang,
            tokoId: g.tokoId,
            jumlah: g.jumlah,
            jumlahTersisa: g.jumlah,
            harga: g.harga,
          })),
        },
      },
    })

    for (const it of resolvedItems) {
      if (it.harga > 0) {
        await tx.bahanToko.upsert({
          where: { bahanId_tokoId: { bahanId: it.id_barang, tokoId: it.tokoId } },
          update: { harga: it.harga },
          create: { bahanId: it.id_barang, tokoId: it.tokoId, harga: it.harga },
        })
      }
      await tx.bahanBaku.update({
        where: { id: it.id_barang },
        data: { stokTotal: { increment: it.jumlah } },
      })
      await tx.stockMovement.create({
        data: { bahanId: it.id_barang, userId, tipe: 'IN', jumlah: it.jumlah, catatan },
      })
    }
    return restock.id
  })

  const [created] = await listBarangMasuk(restockId)
  res.status(201).json(created)
})
