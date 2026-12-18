import type { Request, Response } from 'express'
import type Joi from 'joi'

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function sendError(res: Response, err: unknown) {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    if (err.code === 'P2002') return res.status(409).json({ error: 'Data dengan nama atau identitas yang sama sudah ada.' })
    if (err.code === 'P2003') return res.status(400).json({ error: 'Referensi data tidak valid atau masih digunakan.' })
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message })
  }
  if (typeof err === 'object' && err !== null && 'type' in err) {
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Payload terlalu besar' })
    }
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Format JSON tidak valid' })
    }
  }
  const message = err instanceof Error ? err.message : 'Terjadi kesalahan server'
  if (message.includes('UNIQUE constraint failed')) {
    return res.status(409).json({ error: 'Data dengan nama yang sama sudah ada.' })
  }
  if (message.includes('FOREIGN KEY constraint failed')) {
    return res.status(400).json({ error: 'Referensi data (toko/barang/pesanan) tidak valid.' })
  }
  console.error(err)
  return res.status(500).json({ error: message })
}

export function validateBody<T>(req: Request, schema: Joi.ObjectSchema<T>): T {
  if (typeof req.body !== 'object' || req.body === null || Array.isArray(req.body)) {
    throw new HttpError(400, 'Body JSON wajib diisi')
  }
  const { error, value } = schema.validate(req.body, {
    abortEarly: true,
    stripUnknown: true,
  })
  if (error) {
    throw new HttpError(400, error.details[0]?.message ?? 'Input tidak valid')
  }
  return value
}

export function parsePositiveInt(value: unknown, label: string): number {
  const num = Number(value)
  if (!Number.isInteger(num) || num <= 0) {
    throw new HttpError(400, `${label} tidak valid`)
  }
  return num
}
