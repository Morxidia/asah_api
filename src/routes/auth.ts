import type { IncomingMessage, ServerResponse } from 'node:http'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { prisma } from '../prisma.ts'
import { authenticate } from '../auth.ts'
import {
  HttpError,
  readJson,
  requireNonEmptyString,
  sendJson,
} from '../http.ts'

type LoginBody = {
  username?: unknown
  password?: unknown
}

export async function handleAuth(
  method: string,
  segments: string[],
  req: IncomingMessage,
  res: ServerResponse
): Promise<boolean> {
  if (segments[0] !== 'auth') return false

  if (method === 'POST' && segments.length === 2 && segments[1] === 'login') {
    const body = await readJson<LoginBody>(req)

    const username = requireNonEmptyString(body.username, 'Username')
    const password = requireNonEmptyString(body.password, 'Password')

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

    sendJson(res, 200, {
      token,
      user: {
        id: user.id,
        nama: user.nama,
        username: user.username,
        role: user.role,
      },
    })

    return true
  }

  if (method === 'GET' && segments.length === 2 && segments[1] === 'me') {
    const user = await authenticate(req)
    sendJson(res, 200, { user })
    return true
  }

  return false
}
