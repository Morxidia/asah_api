
import type { IncomingMessage, ServerResponse } from 'node:http'
import { prisma } from '../prisma.ts'
import {
  HttpError,
  parsePositiveInt,
  readJson,
  requireNonEmptyString,
  sendJson,
} from '../http.ts'

type TokoBody = {
  nama?: unknown
  alamat?: unknown
  linkToko?: unknown
}

function optionalString(value: unknown, field: string): string | null {
  if (value === undefined || value === null || value === '') {
    return null
  }

  if (typeof value !== 'string') {
    throw new HttpError(400, `${field} harus berupa teks`)
  }

  return value.trim() || null
}

function validateTokoBody(body: TokoBody) {
  return {
    nama: requireNonEmptyString(body.nama, 'Nama toko'),
    alamat: optionalString(body.alamat, 'Alamat'),
    linkToko: optionalString(body.linkToko, 'Link toko'),
  }
}

export async function handleToko(
  method: string,
  segments: string[],
  req: IncomingMessage,
  res: ServerResponse
): Promise<boolean> {
  if (segments[0] !== 'toko') return false

  // GET /api/toko
  if (method === 'GET' && segments.length === 1) {
    const rows = await prisma.toko.findMany({
      orderBy: { id: 'asc' },
    })

    sendJson(res, 200, rows)
    return true
  }

  // POST /api/toko
  if (method === 'POST' && segments.length === 1) {
    const body = await readJson<TokoBody>(req)
    const data = validateTokoBody(body)

    const created = await prisma.toko.create({ data })

    sendJson(res, 201, created)
    return true
  }

  // PUT /api/toko/:id
  if (method === 'PUT' && segments.length === 2) {
    const id = parsePositiveInt(segments[1], 'ID toko')
    const body = await readJson<TokoBody>(req)
    const data = validateTokoBody(body)

    const exists = await prisma.toko.findUnique({
      where: { id },
    })

    if (!exists) {
      throw new HttpError(404, 'Toko tidak ditemukan')
    }

    const updated = await prisma.toko.update({
      where: { id },
      data,
    })

    sendJson(res, 200, updated)
    return true
  }

  // POST /api/toko/:id/barang
  if (
    method === 'POST' &&
    segments.length === 3 &&
    segments[2] === 'barang'
  ) {
    const idToko = parsePositiveInt(segments[1], 'ID toko')
    const body = await readJson<{ id_barang?: unknown }>(req)
    const idBarang = parsePositiveInt(
      String(body.id_barang ?? ''),
      'ID barang'
    )

    const [toko, bahan] = await Promise.all([
      prisma.toko.findUnique({ where: { id: idToko } }),
      prisma.bahanBaku.findFirst({ where: { id: idBarang, aktif: true } }),
    ])

    if (!toko) throw new HttpError(404, 'Toko tidak ditemukan')
    if (!bahan) throw new HttpError(404, 'Bahan baku tidak ditemukan')

    await prisma.bahanToko.createMany({
      data: [{ tokoId: idToko, bahanId: idBarang }],
      skipDuplicates: true,
    })

    sendJson(res, 201, {
      id_barang: idBarang,
      id_toko: idToko,
    })

    return true
  }

  // DELETE /api/toko/:id/barang/:barangId
  if (
    method === 'DELETE' &&
    segments.length === 4 &&
    segments[2] === 'barang'
  ) {
    const idToko = parsePositiveInt(segments[1], 'ID toko')
    const idBarang = parsePositiveInt(segments[3], 'ID barang')

    await prisma.bahanToko.deleteMany({
      where: {
        tokoId: idToko,
        bahanId: idBarang,
      },
    })

    sendJson(res, 200, { ok: true })
    return true
  }

  return false
}
