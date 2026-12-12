import type { IncomingMessage, ServerResponse } from 'node:http'
import { prisma } from '../prisma.ts'
import { HttpError, parsePositiveInt, readJson, requireNumber, sendJson } from '../http.ts'

type FlowInput = { id_barang: number; id_toko: number | null; jumlah: number; harga: number }


function parseItems(raw: unknown): FlowInput[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new HttpError(400, 'Minimal satu barang harus dipilih')
  }
  const merged = new Map<number, FlowInput>()
  for (const entry of raw) {
    const obj = (entry ?? {}) as {
      id_barang?: unknown; id_toko?: unknown; jumlah?: unknown
      harga_dibayar?: unknown; estimasi_harga_satuan?: unknown
    }
    const id_barang = parsePositiveInt(String(obj.id_barang ?? ''), 'ID barang')
    const id_toko = obj.id_toko ? parsePositiveInt(String(obj.id_toko), 'ID toko') : null
    const jumlah = requireNumber(obj.jumlah, 'Jumlah barang', 0, false)
    const rawHarga = obj.harga_dibayar ?? obj.estimasi_harga_satuan
    const harga = rawHarga !== undefined && rawHarga !== '' ? requireNumber(rawHarga, 'Harga', 0, true) : 0
    const prev = merged.get(id_barang)
    merged.set(id_barang, {
      id_barang,
      id_toko: id_toko ?? prev?.id_toko ?? null,
      jumlah: (prev?.jumlah ?? 0) + jumlah,
      harga: harga || (prev?.harga ?? 0),
    })
  }
  return [...merged.values()]
}

const parseDate = (raw: unknown) =>
  typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())
    ? new Date(`${raw.trim()}T00:00:00.000Z`)
    : new Date()

export async function listPesanan() {
  const [orders, bahans, tokos] = await Promise.all([
    prisma.pesananBelanja.findMany({ orderBy: { id: 'desc' }, include: { PesananItem: true } }),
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
      status: o.status === 'SELESAI' ? 'completed' : 'ordered',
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

export async function listBarangMasuk() {
  const rows = await prisma.restock.findMany({
    orderBy: { id: 'desc' },
    include: { Toko: true, RestockItem: { include: { BahanBaku: true } } },
  })
  return rows.map(r => ({
    id: r.id,
    id_pesanan: null,
    id_toko: r.tokoId,
    nama_toko: r.Toko.nama,
    tanggal: r.tanggal.toISOString().slice(0, 10),
    total_biaya: r.RestockItem.reduce((s, i) => s + Number(i.jumlah) * Number(i.harga ?? 0), 0),
    catatan: '',
    items: r.RestockItem.map(i => ({
      id_barang: i.bahanId,
      id_toko: r.tokoId,
      nama_toko: r.Toko.nama,
      nama_barang: i.BahanBaku.nama,
      satuan: i.BahanBaku.satuan,
      jumlah: Number(i.jumlah),
      harga_dibayar: Number(i.harga ?? 0),
    })),
  }))
}

export async function handleFlow(
  method: string,
  segments: string[],
  req: IncomingMessage,
  res: ServerResponse,
  userId: number
): Promise<boolean> {
  const [resource, idStr, sub, barangIdStr, action] = segments

  if (resource === 'pesanan' && segments.length === 1) {
    if (method === 'GET') { sendJson(res, 200, await listPesanan()); return true }
    if (method === 'POST') {
      const body = await readJson<{ id_toko?: unknown; tanggal?: unknown; catatan?: unknown; items?: unknown }>(req)
      const fallbackToko = body.id_toko ? parsePositiveInt(String(body.id_toko), 'ID toko') : null
      const items = parseItems(body.items)
      const firstToko = (await prisma.toko.findFirst({ select: { id: true } }))?.id
      if (!firstToko && !fallbackToko && items.some(i => !i.id_toko)) {
        throw new HttpError(400, 'Tambahkan minimal satu toko terlebih dahulu')
      }

      const created = await prisma.$transaction(async tx =>
        tx.pesananBelanja.create({
          data: {
            userId,
            tanggal: parseDate(body.tanggal),
            teks: typeof body.catatan === 'string' && body.catatan.trim() ? body.catatan.trim() : 'Pesanan belanja',
            status: 'MENUNGGU',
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
      sendJson(res, 201, all.find(p => p.id === created.id))
      return true
    }
  }

  if (resource === 'pesanan' && idStr === 'auto-low-stock' && method === 'POST' && segments.length === 2) {
    const [bahans, firstToko] = await Promise.all([
      prisma.bahanBaku.findMany({ where: { aktif: true }, include: { BahanToko: true } }),
      prisma.toko.findFirst({ select: { id: true } }),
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
        status: 'MENUNGGU',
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
    sendJson(res, 201, all.find(p => p.id === created.id))
    return true
  }

  if (
  resource === 'pesanan' &&
  sub === 'items' &&
  action === 'check' &&
  method === 'PATCH' &&
  segments.length === 5
) {
  const idPesanan = parsePositiveInt(idStr, 'ID pesanan')
  const idBarang = parsePositiveInt(barangIdStr, 'ID barang')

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

  sendJson(res, 200, {
    is_checked: updated.isChecked,
  })

  return true
}

  if (resource === 'pesanan' && method === 'DELETE' && segments.length === 2) {
    const idPesanan = parsePositiveInt(idStr, 'ID pesanan')
    const pesanan = await prisma.pesananBelanja.findUnique({
      where: { id: idPesanan },
      select: { id: true, status: true },
    })
    if (!pesanan) throw new HttpError(404, 'Pesanan tidak ditemukan')
    if (pesanan.status !== 'MENUNGGU') {
      throw new HttpError(400, 'Hanya pesanan yang sedang menunggu yang dapat dihapus')
    }

    await prisma.$transaction(async tx => {
      await tx.pesananItem.deleteMany({ where: { pesananId: idPesanan } })
      await tx.pesananBelanja.delete({ where: { id: idPesanan } })
    })

    sendJson(res, 200, { ok: true, id: idPesanan })
    return true
  }

  if (resource === 'barang-masuk' && segments.length === 1) {
    if (method === 'GET') { sendJson(res, 200, await listBarangMasuk()); return true }
    if (method === 'POST') {
      const body = await readJson<{ id_pesanan?: unknown; id_toko?: unknown; tanggal?: unknown; catatan?: unknown; items?: unknown }>(req)
      const idPesanan = body.id_pesanan ? parsePositiveInt(String(body.id_pesanan), 'ID pesanan') : null
      const fallbackToko = body.id_toko ? parsePositiveInt(String(body.id_toko), 'ID toko') : null
      const items = parseItems(body.items)
      const firstToko = (await prisma.toko.findFirst({ select: { id: true } }))?.id
      const tanggal = parseDate(body.tanggal)
      const catatan = typeof body.catatan === 'string' ? body.catatan.trim() : 'Barang masuk'

      const firstRestockId = await prisma.$transaction(async tx => {
        if (idPesanan !== null) {
          const upd = await tx.pesananBelanja.updateMany({
            where: { id: idPesanan, status: 'MENUNGGU' },
            data: { status: 'SELESAI' },
          })
          if (upd.count === 0) throw new HttpError(400, 'Pesanan tidak ditemukan atau sudah selesai')
        }

        const byToko = new Map<number, FlowInput[]>()
        for (const it of items) {
          const tId = it.id_toko ?? fallbackToko ?? firstToko
          if (!tId) throw new HttpError(400, 'Toko tidak ditemukan')
          const arr = byToko.get(tId) ?? []
          arr.push(it)
          byToko.set(tId, arr)
        }

        let createdId = 0
        for (const [tokoId, group] of byToko) {
          const restock = await tx.restock.create({
            data: {
              tokoId,
              userId,
              tanggal,
              RestockItem: {
                create: group.map(g => ({
                  bahanId: g.id_barang,
                  jumlah: g.jumlah,
                  jumlahTersisa: g.jumlah,
                  harga: g.harga,
                })),
              },
            },
          })
          if (!createdId) createdId = restock.id
        }

        for (const it of items) {
          await tx.bahanBaku.update({
            where: { id: it.id_barang },
            data: { stokTotal: { increment: it.jumlah } },
          })
          await tx.stockMovement.create({
            data: { bahanId: it.id_barang, userId, tipe: 'IN', jumlah: it.jumlah, catatan },
          })
        }
        return createdId
      })

      const all = await listBarangMasuk()
      sendJson(res, 201, all.find(m => m.id === firstRestockId))
      return true
    }
  }
  return false
}
