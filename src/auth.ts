
import type { IncomingMessage } from 'node:http'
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

export async function authenticate(
  req: IncomingMessage
): Promise<AuthUser> {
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

  let payload: JwtPayload

  try {
    const decoded = jwt.verify(token, secret)

    if (
      typeof decoded === 'string' ||
      typeof decoded.userId !== 'number'
    ) {
      throw new Error('Payload token tidak valid')
    }

    payload = decoded as JwtPayload
  } catch {
    throw new HttpError(401, 'Token tidak valid atau sudah kedaluwarsa')
  }

  const user = await prisma.user.findFirst({
    where: {
      id: payload.userId,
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
