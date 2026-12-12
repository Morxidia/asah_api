import type { IncomingMessage, ServerResponse } from 'node:http'
import { prisma } from '../prisma.ts'
import { HttpError, parsePositiveInt, readJson, requireNumber, sendJson } from '../http.ts'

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

export async function handleKitchen(
  method: string,
  segments: string[],
  req: IncomingMessage,
  res: ServerResponse,
  userId: number
): Promise<boolean> {
  if (segments[0] !== 'barang-digunakan' || segments.length !== 1) return false

  if (method === 'GET') {
    sendJson(res, 200, await listBarangDigunakan())
    return true
  }

  if (method === 'POST') {
    const body = await readJson<{ tanggal?: unknown; catatan?: unknown; items?: unknown }>(req)
    const tanggal =
      typeof body.tanggal === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.tanggal.trim())
        ? new Date(`${body.tanggal.trim()}T00:00:00.000Z`)
        : new Date()
    const catatan = typeof body.catatan === 'string' ? body.catatan.trim() : 'Pemakaian dapur'

    if (!Array.isArray(body.items) || body.items.length === 0) {
      throw new HttpError(400, 'Minimal satu barang harus dipilih')
    }
    const items = body.items.map(entry => {
      const obj = (entry ?? {}) as { id_barang?: unknown; jumlah?: unknown }
      return {
        id_barang: parsePositiveInt(String(obj.id_barang ?? ''), 'ID barang'),
        jumlah: requireNumber(obj.jumlah, 'Jumlah diambil', 0, false),
      }
    })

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
    sendJson(res, 201, all.find(d => d.id === firstId))
    return true
  }

  return false
}
