
import type { IncomingMessage, ServerResponse } from 'node:http'
import { prisma } from '../prisma.ts'
import {
  HttpError,
  parsePositiveInt,
  readJson,
  requireNonEmptyString,
  requireNumber,
  sendJson,
} from '../http.ts'

type BarangBody = {
  nama?: unknown
  jenis?: unknown
  stock?: unknown
  min_stok?: unknown
  satuan?: unknown
  toko_ids?: unknown
}

function parseTokoIds(raw: unknown): number[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new HttpError(400, 'Pilih minimal satu toko/supplier')
  }

  const unique = new Set<number>()

  for (const val of raw) {
    unique.add(parsePositiveInt(String(val), 'ID toko'))
  }

  return [...unique]
}

// Mengambil bahan baku beserta daftar toko pemasoknya
async function listBarangWithToko() {
  const rows = await prisma.bahanBaku.findMany({
    where: { aktif: true },
    orderBy: { id: 'asc' },
    include: {
      BahanToko: {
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
      }))
      .sort((a, b) => a.nama.localeCompare(b.nama)),
  }))
}

async function validateTokoExists(tokoIds: number[]) {
  const toko = await prisma.toko.findMany({
    where: {
      id: { in: tokoIds },
    },
    select: { id: true },
  })

  if (toko.length !== tokoIds.length) {
    throw new HttpError(400, 'Salah satu ID toko tidak ditemukan')
  }
}

export async function handleBarang(
  method: string,
  segments: string[],
  req: IncomingMessage,
  res: ServerResponse
): Promise<boolean> {
  if (segments[0] !== 'barang') return false

  // GET /api/barang
  if (method === 'GET' && segments.length === 1) {
    const rows = await listBarangWithToko()

    sendJson(res, 200, rows)
    return true
  }

  // POST /api/barang
  if (method === 'POST' && segments.length === 1) {
    const body = await readJson<BarangBody>(req)

    const nama = requireNonEmptyString(body.nama, 'Nama barang')
    const jenis = requireNonEmptyString(body.jenis, 'Jenis barang')
    const stock = requireNumber(body.stock, 'Stok awal', 0, true)
    const minStok = requireNumber(body.min_stok, 'Batas minimum', 0, false)
    const satuan = requireNonEmptyString(body.satuan, 'Satuan')
    const tokoIds = parseTokoIds(body.toko_ids)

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

    sendJson(res, 201, result)
    return true
  }

  // PUT /api/barang/:id/toko
  // Mengganti seluruh daftar toko pemasok bahan baku
  if (
    method === 'PUT' &&
    segments.length === 3 &&
    segments[2] === 'toko'
  ) {
    const idBarang = parsePositiveInt(segments[1], 'ID barang')

    const body = await readJson<{ toko_ids?: unknown }>(req)
    const tokoIds = parseTokoIds(body.toko_ids)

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

    sendJson(res, 200, updated)
    return true
  }

  // DELETE /api/barang/:id (soft-delete via flag aktif=false)
  if (method === 'DELETE' && segments.length === 2) {
    const idBarang = parsePositiveInt(segments[1], 'ID barang')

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

    sendJson(res, 200, { ok: true, id: idBarang, aktif: false })
    return true
  }

  return false
}
