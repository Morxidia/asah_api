import { Router } from 'express'
import Joi from 'joi'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { prisma } from '../prisma.ts'
import { requireAuth } from '../auth.ts'
import type { AuthUser } from '../auth.ts'
import { HttpError, validateBody } from '../http.ts'

const loginSchema = Joi.object<{ username: string; password: string }>({
  username: Joi.string().trim().required(),
  password: Joi.string().trim().required(),
})

export const authRouter = Router()

authRouter.post('/login', async (req, res) => {
  const { username, password } = validateBody(req, loginSchema)

  const user = await prisma.user.findUnique({
    where: { username },
  })

  if (!user || !user.aktif || !user.passwordHash) {
    throw new HttpError(401, 'Username atau password salah')
  }

  if (user.terkunciSampai && user.terkunciSampai.getTime() > Date.now()) {
    throw new HttpError(423, 'Akun sementara terkunci. Coba lagi nanti.')
  }

  const validPassword = await bcrypt.compare(password, user.passwordHash)

  if (!validPassword) {
    const gagalN = user.gagalN + 1

    await prisma.user.update({
      where: { id: user.id },
      data: gagalN >= 5
        ? {
            gagalN: 0,
            terkunciSampai: new Date(Date.now() + 15 * 60 * 1000),
          }
        : { gagalN },
    })

    throw new HttpError(401, 'Username atau password salah')
  }

  const secret = process.env.JWT_SECRET

  if (!secret) {
    throw new HttpError(500, 'Konfigurasi JWT_SECRET belum tersedia')
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      gagalN: 0,
      terkunciSampai: null,
    },
  })

  const token = jwt.sign(
    { userId: user.id },
    secret,
    { expiresIn: '8h' }
  )

  res.json({
    token,
    user: {
      id: user.id,
      nama: user.nama,
      username: user.username,
      role: user.role,
    },
  })
})

authRouter.get('/me', requireAuth, (_req, res) => {
  res.json({ user: res.locals.authUser as AuthUser })
})
