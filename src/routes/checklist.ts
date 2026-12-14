import { Router } from 'express'
import Joi from 'joi'
import { prisma } from '../prisma.ts'
import { allowRoles, requireAuth } from '../auth.ts'
import { HttpError, parsePositiveInt, validateBody } from '../http.ts'

const checklistSchema = Joi.object<{ teks: string }>({
  teks: Joi.string().trim().required(),
})

export const checklistRouter = Router()

checklistRouter.use(requireAuth)

// GET /api/checklist
checklistRouter.get('/', allowRoles('LOGISTIK', 'MANAJEMEN'), async (_req, res) => {
  const rows = await prisma.checklistItem.findMany({
    orderBy: { id: 'asc' },
  })
  res.json(rows)
})

// POST /api/checklist
checklistRouter.post('/', allowRoles('LOGISTIK'), async (req, res) => {
  const { teks } = validateBody(req, checklistSchema)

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
    res.status(201).json(created)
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
})

// PATCH /api/checklist/:id/toggle
checklistRouter.patch('/:id/toggle', allowRoles('LOGISTIK'), async (req, res) => {
  const id = parsePositiveInt(req.params.id, 'ID checklist')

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

  res.json({
    id: updated.id,
    teks: updated.teks,
    selesai: updated.selesai,
  })
})
