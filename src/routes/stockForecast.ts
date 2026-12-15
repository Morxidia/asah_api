import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import Joi from 'joi'
import { allowRoles, requireAuth } from '../auth.ts'
import { HttpError } from '../http.ts'
import { prisma } from '../prisma.ts'
import { callAe } from './chatAe.ts'

const PAGE_SIZE = 20
const HORIZON = 7
const key = (name: string) => name.normalize('NFKC').trim().toLocaleLowerCase('id')

type Projection = {
  unit: string
  startingStock: number
  projectedStock: number
  daysUntilEmpty: number | null
  suggestedPurchase: number
  dailyStock: number[]
}

function isQuantity(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

const querySchema = Joi.object<{ search: string; page: number; demo: boolean }>({
  search: Joi.string().trim().allow('').max(100).default(''),
  page: Joi.number().integer().min(1).max(10000).default(1),
  demo: Joi.boolean().default(false),
})

export const forecastDemoEnabled = () => process.env.SULTAF_STOCK_FORECAST_DEMO === '1'

export async function getStockForecast(search: string, page: number, demo: boolean, requestId: string) {
  const where = { aktif: true, ...(search ? { nama: { contains: search, mode: 'insensitive' as const } } : {}) }
  const [total, materials] = await prisma.$transaction([
    prisma.bahanBaku.count({ where }),
    prisma.bahanBaku.findMany({
      where, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE,
      orderBy: [{ nama: 'asc' }, { id: 'asc' }],
      select: { id: true, nama: true, satuan: true, stokTotal: true, stokMinimum: true },
    }),
  ])

  let model: string | null = null
  let source: 'synthetic_demo' | null = null
  let forecastStatus: 'available' | 'unavailable' | 'empty' | 'insufficient_history' = materials.length
    ? (demo ? 'unavailable' : 'insufficient_history') : 'empty'
  const projections = new Map<string, Projection>()
  if (demo && materials.length) {
    try {
      const forecast = await callAe('stock/forecast', {
        material_names: materials.map(item => item.nama),
        horizon_hari: HORIZON,
        limit: PAGE_SIZE,
      }, requestId, AbortSignal.timeout(12000))
      if (forecast.horizon_hari !== HORIZON || forecast.data_label !== 'synthetic_demo'
        || typeof forecast.model_terpilih !== 'string' || !Array.isArray(forecast.items)) {
        throw new Error('Format prediksi tidak dikenal')
      }
      for (const item of forecast.items) {
        if (typeof item?.nama_bahan !== 'string' || typeof item.satuan !== 'string'
          || !isQuantity(item.stok_sekarang) || !isQuantity(item.proyeksi_akhir)
          || !isQuantity(item.rekomendasi_beli) || !Array.isArray(item.proyeksi)
          || item.proyeksi.length !== HORIZON || !item.proyeksi.every(isQuantity)
          || !(item.hari_habis === null || (Number.isInteger(item.hari_habis)
            && item.hari_habis >= 0 && item.hari_habis <= HORIZON))) {
          throw new Error('Baris prediksi tidak valid')
        }
        projections.set(key(item.nama_bahan), {
          unit: item.satuan, startingStock: item.stok_sekarang, projectedStock: item.proyeksi_akhir,
          daysUntilEmpty: item.hari_habis, suggestedPurchase: item.rekomendasi_beli, dailyStock: item.proyeksi,
        })
      }
      model = forecast.model_terpilih
      source = forecast.data_label
      forecastStatus = 'available'
    } catch {
      projections.clear()
    }
  }

  return {
    requestId, page, pageSize: PAGE_SIZE, total, horizonDays: HORIZON, model, source, forecastStatus, demoEnabled: forecastDemoEnabled(),
    items: materials.map(item => ({
      id: item.id, name: item.nama, unit: item.satuan,
      stock: Number(item.stokTotal), minimum: Number(item.stokMinimum),
      projection: projections.get(key(item.nama)) ?? null,
    })),
  }
}

export const stockForecastRouter = Router()

stockForecastRouter.get('/', requireAuth, allowRoles('MANAJEMEN'), async (req, res) => {
  const { value, error } = querySchema.validate(req.query)
  if (error) throw new HttpError(400, 'Parameter pencarian, halaman, atau mode tidak valid.')
  if (value.demo && !forecastDemoEnabled()) throw new HttpError(404, 'Demo prediksi tidak tersedia.')
  const requestId = randomUUID()
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Request-ID', requestId)
  res.json(await getStockForecast(value.search, value.page, value.demo, requestId))
})
