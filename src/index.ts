
import dotenv from 'dotenv'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'

import { HttpError, sendError, sendJson } from './http.ts'
import { authenticate, requireAnyRole } from './auth.ts'
import type { AuthUser } from './auth.ts'

import { handleAuth } from './routes/auth.ts'
import { handleBarang } from './routes/barang.ts'
import { handleChat } from './routes/chat.ts'
import { handleChecklist } from './routes/checklist.ts'
import { handleFlow } from './routes/flow.ts'
import { handleKitchen } from './routes/kitchen.ts'
import { handleToko } from './routes/toko.ts'

// Memuat environment variable dari server/.env
dotenv.config({
  path: resolve(dirname(fileURLToPath(import.meta.url)), '../.env'),
})

type AppRole = AuthUser['role']

const ALL_ROLES: readonly AppRole[] = [
  'KOKI',
  'LOGISTIK',
  'MANAJEMEN',
]

const KOKI_MANAJEMEN: readonly AppRole[] = [
  'KOKI',
  'MANAJEMEN',
]

const LOGISTIK_MANAJEMEN: readonly AppRole[] = [
  'LOGISTIK',
  'MANAJEMEN',
]

function rolesForRequest(
  method: string,
  segments: string[]
): readonly AppRole[] | null {
  const [resource, id, sub, , action] = segments

  // AUTH
  if (
    resource === 'auth' &&
    method === 'GET' &&
    segments.length === 2 &&
    id === 'me'
  ) {
    return ALL_ROLES
  }

  // MASTER BAHAN
  if (resource === 'barang') {
    if (method === 'GET' && segments.length === 1) {
      return ALL_ROLES
    }

    if (method === 'POST' && segments.length === 1) {
      return ['MANAJEMEN']
    }

    if (
      method === 'PUT' &&
      segments.length === 3 &&
      sub === 'toko'
    ) {
      return ['MANAJEMEN']
    }

    if (method === 'DELETE' && segments.length === 2) {
      return ['MANAJEMEN']
    }
  }

  // SUPPLIER
  if (resource === 'toko') {
    if (method === 'GET' && segments.length === 1) {
      return ALL_ROLES
    }

    if (
      method === 'POST' &&
      segments.length === 1
    ) {
      return ['MANAJEMEN']
    }

    if (
      method === 'PUT' &&
      segments.length === 2
    ) {
      return ['MANAJEMEN']
    }

    if (
      method === 'POST' &&
      segments.length === 3 &&
      sub === 'barang'
    ) {
      return ['MANAJEMEN']
    }

    if (
      method === 'DELETE' &&
      segments.length === 4 &&
      sub === 'barang'
    ) {
      return ['MANAJEMEN']
    }
  }

  // PESANAN
  if (resource === 'pesanan') {
    if (method === 'GET' && segments.length === 1) {
      return ALL_ROLES
    }

    if (method === 'POST' && segments.length === 1) {
      return KOKI_MANAJEMEN
    }

    if (
      method === 'POST' &&
      segments.length === 2 &&
      id === 'auto-low-stock'
    ) {
      return KOKI_MANAJEMEN
    }

    if (
      method === 'PATCH' &&
      segments.length === 5 &&
      sub === 'items' &&
      action === 'check'
    ) {
      return ['LOGISTIK']
    }

    if (method === 'DELETE' && segments.length === 2) {
      return KOKI_MANAJEMEN
    }
  }

  // PENERIMAAN BARANG
  if (resource === 'barang-masuk' && segments.length === 1) {
    if (method === 'GET' || method === 'POST') {
      return LOGISTIK_MANAJEMEN
    }
  }

  // CHECKLIST
  if (resource === 'checklist') {
    if (method === 'GET' && segments.length === 1) {
      return LOGISTIK_MANAJEMEN
    }

    if (method === 'POST' && segments.length === 1) {
      return ['LOGISTIK']
    }

    if (
      method === 'PATCH' &&
      segments.length === 3 &&
      sub === 'toggle'
    ) {
      return ['LOGISTIK']
    }
  }

  // STOK HARIAN
  if (resource === 'barang-digunakan' && segments.length === 1) {
    if (method === 'GET' || method === 'POST') {
      return KOKI_MANAJEMEN
    }
  }

  // AI PROCUREMENT
  if (
    resource === 'chat' &&
    method === 'POST' &&
    segments.length === 1
  ) {
    return KOKI_MANAJEMEN
  }

  return null
}

const port = Number(process.env.PORT ?? 3000)

const server = createServer(async (req, res) => {
  try {
    // Menangani CORS preflight request
    if (req.method === 'OPTIONS') {
      sendJson(res, 204, {})
      return
    }

    const url = new URL(
      req.url ?? '/',
      `http://${req.headers.host ?? 'localhost'}`
    )

    const method = req.method ?? 'GET'

    // Endpoint pemeriksaan server (publik)
    if (url.pathname === '/api/health') {
      sendJson(res, 200, { ok: true })
      return
    }

    // Memastikan URL menggunakan prefix API
    if (!url.pathname.startsWith('/api/')) {
      throw new HttpError(404, 'Endpoint tidak ditemukan')
    }

    const segments = url.pathname
      .slice('/api/'.length)
      .split('/')
      .filter(Boolean)

    // Endpoint login dapat diakses tanpa token
    const isLogin =
  method === 'POST' &&
  segments.length === 2 &&
  segments[0] === 'auth' &&
  segments[1] === 'login'

// Login merupakan satu-satunya endpoint selain health
// yang boleh diakses tanpa JWT.
if (isLogin) {
  const handled = await handleAuth(method, segments, req, res)

  if (!handled) {
    throw new HttpError(404, 'Endpoint tidak ditemukan')
  }

  return
}

// Semua endpoint lainnya wajib memiliki JWT valid.
const authUser = await authenticate(req)

// Periksa izin role sebelum menjalankan handler.
const allowedRoles = rolesForRequest(method, segments)

if (!allowedRoles) {
  throw new HttpError(
    404,
    `Rute ${method} ${url.pathname} tidak ditemukan`
  )
}

requireAnyRole(authUser, allowedRoles)

const userId = authUser.id

    // Meneruskan permintaan ke route yang sesuai
    const handled =
      (await handleAuth(method, segments, req, res)) ||
      (await handleToko(method, segments, req, res)) ||
      (await handleBarang(method, segments, req, res)) ||
      (await handleFlow(method, segments, req, res, userId)) ||
      (await handleKitchen(method, segments, req, res, userId)) ||
      (await handleChecklist(method, segments, req, res)) ||
      (await handleChat(method, segments, req, res, userId))

    if (!handled) {
      throw new HttpError(
        404,
        `Rute ${method} ${url.pathname} tidak ditemukan`
      )
    }
  } catch (err) {
    sendError(res, err)
  }
})

server.listen(port, () => {
  console.log(
    `Sultaf Inventory API listening on http://localhost:${port}`
  )
})
