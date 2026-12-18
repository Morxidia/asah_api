import dotenv from 'dotenv'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import type { NextFunction, Request, Response } from 'express'

import { HttpError, sendError } from './http.ts'
import { authRouter } from './routes/auth.ts'
import { barangRouter } from './routes/barang.ts'
import { chatRouter } from './routes/chat.ts'
import { checklistRouter } from './routes/checklist.ts'
import { flowRouter } from './routes/flow.ts'
import { kitchenRouter } from './routes/kitchen.ts'
import { stockForecastRouter } from './routes/stockForecast.ts'
import { tokoRouter } from './routes/toko.ts'
import { aiSupplierRouter } from './routes/aiSupplier.ts'

// Memuat environment variable dari .env
dotenv.config({
  path: resolve(dirname(fileURLToPath(import.meta.url)), '../.env'),
})

export const app = express()

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key')
  if (req.method === 'OPTIONS') {
    res.sendStatus(204)
    return
  }
  next()
})

app.use(express.json({ limit: '1mb' }))

app.get('/api/health', (_req, res) => {
  res.json({ ok: true })
})

app.use('/api/auth', authRouter)
app.use('/api/toko', tokoRouter)
app.use('/api/ai/kandidat-supplier', aiSupplierRouter)
app.use('/api/barang', barangRouter)
app.use('/api/v1/inventory/forecast', stockForecastRouter)
app.use('/api', flowRouter)
app.use('/api/barang-digunakan', kitchenRouter)
app.use('/api/checklist', checklistRouter)
app.use('/api/chat', chatRouter)

app.use('/api', (req, _res, next) => {
  next(new HttpError(404, `Rute ${req.method} ${req.originalUrl.split('?')[0]} tidak ditemukan`))
})

app.use((_req, _res, next) => {
  next(new HttpError(404, 'Endpoint tidak ditemukan'))
})

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  sendError(res, err)
})

const port = Number(process.env.PORT ?? 3000)

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  app.listen(port, () => {
    console.log(`Sultaf Inventory API listening on http://localhost:${port}`)
  })
}
