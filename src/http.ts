import type { IncomingMessage, ServerResponse } from 'node:http'

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function sendJson(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key',
  })
  res.end(JSON.stringify(data))
}

export function sendError(res: ServerResponse, err: unknown) {
  if (err instanceof HttpError) {
    return sendJson(res, err.status, { error: err.message })
  }
  const message = err instanceof Error ? err.message : 'Terjadi kesalahan server'
  if (message.includes('UNIQUE constraint failed')) {
    return sendJson(res, 409, { error: 'Data dengan nama yang sama sudah ada.' })
  }
  if (message.includes('FOREIGN KEY constraint failed')) {
    return sendJson(res, 400, { error: 'Referensi data (toko/barang/pesanan) tidak valid.' })
  }
  console.error(err)
  return sendJson(res, 500, { error: message })
}

export async function readJson<T>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buf.length
    if (size > 1_000_000) throw new HttpError(413, 'Payload terlalu besar')
    chunks.push(buf)
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  if (!raw) throw new HttpError(400, 'Body JSON wajib diisi')
  try {
    return JSON.parse(raw) as T
  } catch {
    throw new HttpError(400, 'Format JSON tidak valid')
  }
}

export function parsePositiveInt(value: string, label: string): number {
  const num = Number(value)
  if (!Number.isInteger(num) || num <= 0) {
    throw new HttpError(400, `${label} tidak valid`)
  }
  return num
}

export function requireNonEmptyString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new HttpError(400, `${label} wajib diisi`)
  }
  return value.trim()
}

export function requireNumber(value: unknown, label: string, minValue: number, inclusive = true): number {
  const num = Number(value)
  if (typeof value === 'boolean' || value === '' || value === null || Number.isNaN(num)) {
    throw new HttpError(400, `${label} harus berupa angka`)
  }
  if (inclusive ? num < minValue : num <= minValue) {
    throw new HttpError(
      400,
      `${label} harus ${inclusive ? 'minimal' : 'lebih dari'} ${minValue}`
    )
  }
  return num
}
