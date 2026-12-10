import type { IncomingMessage, ServerResponse } from 'node:http'

import { prisma } from '../prisma.ts'

import {
  HttpError,
  parsePositiveInt,
  readJson,
  requireNonEmptyString,
  sendJson,
} from '../http.ts'

export async function handleChecklist(
  method: string,
  segments: string[],
  req: IncomingMessage,
  res: ServerResponse
): Promise<boolean> {
  if (segments[0] !== 'checklist') return false

  // GET /api/checklist
  if (method === 'GET' && segments.length === 1) {
    const rows = await prisma.checklistItem.findMany({
      orderBy: { id: 'asc' },
    })

    sendJson(res, 200, rows)
    return true
  }

  // POST /api/checklist
  if (method === 'POST' && segments.length === 1) {
    const body = await readJson<{ teks?: unknown }>(req)
    const teks = requireNonEmptyString(body.teks, 'Teks checklist')

    const exists = await prisma.checklistItem.findFirst({
      where: {
        teks: {
          equals: teks,
          mode: 'insensitive',
        },
      },
      select: { id: true },
    })

    if (exists) {
      throw new HttpError(409, 'Item itu sudah ada di checklist.')
    }

    try {
      const created = await prisma.checklistItem.create({
        data: { teks },
      })

      sendJson(res, 201, created)
      return true
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        throw new HttpError(409, 'Item itu sudah ada di checklist.')
      }

      throw error
    }
  }

  // PATCH /api/checklist/:id/toggle
  if (
    method === 'PATCH' &&
    segments.length === 3 &&
    segments[2] === 'toggle'
  ) {
    const id = parsePositiveInt(segments[1], 'ID checklist')

    const current = await prisma.checklistItem.findUnique({
      where: { id },
    })

    if (!current) {
      throw new HttpError(404, 'Item checklist tidak ditemukan')
    }

    const updated = await prisma.checklistItem.update({
      where: { id },
      data: { selesai: !current.selesai },
    })

    sendJson(res, 200, {
      id: updated.id,
      teks: updated.teks,
      selesai: updated.selesai,
    })

    return true
  }

  return false
}
