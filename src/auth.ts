
import { timingSafeEqual } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import { prisma } from './prisma.ts'
import { HttpError } from './http.ts'

export type AuthUser = {
  id: number
  nama: string
  username: string
  role: 'KOKI' | 'LOGISTIK' | 'MANAJEMEN'
}

type JwtPayload = {
  userId: number
}

function verifyApiKey(provided: string, configured: string | undefined): number {
  if (!configured) {
    throw new HttpError(401, 'API key tidak valid')
  }

  const a = Buffer.from(provided.trim())
  const b = Buffer.from(configured)

  if (a.length === 0 || a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new HttpError(401, 'API key tidak valid')
  }

  const userId = Number(process.env.API_KEY_USER_ID ?? 1)
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new HttpError(500, 'Konfigurasi API_KEY_USER_ID tidak valid')
  }

  return userId
}

export async function authenticate(
  req: IncomingMessage
): Promise<AuthUser> {
  const apiKeyHeader = req.headers['x-api-key']
  let userId: number

  if (typeof apiKeyHeader === 'string') {
    userId = verifyApiKey(apiKeyHeader, process.env.API_KEY)
  } else {
    const authorization = req.headers.authorization

    if (!authorization?.startsWith('Bearer ')) {
      throw new HttpError(401, 'Silakan login terlebih dahulu')
    }

    const token = authorization.slice(7).trim()

    if (!token) {
      throw new HttpError(401, 'Token tidak ditemukan')
    }

    const secret = process.env.JWT_SECRET

    if (!secret) {
      throw new HttpError(500, 'Konfigurasi JWT_SECRET belum tersedia')
    }

    try {
      const decoded = jwt.verify(token, secret)

      if (
        typeof decoded === 'string' ||
        typeof decoded.userId !== 'number'
      ) {
        throw new Error('Payload token tidak valid')
      }

      userId = (decoded as JwtPayload).userId
    } catch {
      throw new HttpError(401, 'Token tidak valid atau sudah kedaluwarsa')
    }
  }

  const user = await prisma.user.findFirst({
    where: {
      id: userId,
      aktif: true,
    },
    select: {
      id: true,
      nama: true,
      username: true,
      role: true,
    },
  })

  if (!user || !user.username) {
    throw new HttpError(401, 'Akun tidak aktif atau tidak ditemukan')
  }

  return {
    ...user,
    username: user.username,
  }
}

export function requireAnyRole(
  user: AuthUser,
  roles: readonly AuthUser['role'][]
): void {
  if (!roles.includes(user.role)) {
    throw new HttpError(
      403,
      'Anda tidak memiliki izin untuk melakukan tindakan ini'
    )
  }
}

export function requireRole(
  user: AuthUser,
  role: AuthUser['role']
): void {
  requireAnyRole(user, [role])
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  res.locals.authUser = await authenticate(req)
  next()
}

export function allowRoles(...roles: AuthUser['role'][]) {
  return (_req: Request, res: Response, next: NextFunction): void => {
    requireAnyRole(res.locals.authUser as AuthUser, roles)
    next()
  }
}
