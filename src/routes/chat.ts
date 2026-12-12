import { randomUUID } from 'node:crypto'
import { publicCandidates } from './supplierDirectory.ts'
import { callAe, interpret, materialUuid, withConversation } from './chatAe.ts'
import type { IncomingMessage, ServerResponse } from 'node:http'

import { prisma } from '../prisma.ts'
import { HttpError, readJson, requireNonEmptyString, sendJson } from '../http.ts'

async function replyFromDatabase(pesan: string): Promise<string> {
  const q = pesan.toLowerCase()

  if (
    q.includes('menipis') ||
    q.includes('kurang') ||
    q.includes('habis') ||
    q.includes('restock')
  ) {
    const bahans = await prisma.bahanBaku.findMany({
      where: { aktif: true },
      select: {
        nama: true,
        stokTotal: true,
        stokMinimum: true,
        satuan: true,
      },
      orderBy: { nama: 'asc' },
    })

    const low = bahans.filter(
      b => Number(b.stokTotal) <= Number(b.stokMinimum)
    )

    if (low.length === 0) {
      return 'Semua stok barang saat ini aman di atas batas minimum.'
    }

    const list = low
      .map(b => `${b.nama} (${b.stokTotal}/${b.stokMinimum} ${b.satuan})`)
      .join(', ')

    return `Barang dengan stok menipis saat ini: ${list}. Anda bisa membuat pesanan melalui menu Pesanan.`
  }

  if (q.includes('pesanan') || q.includes('order')) {
    const orders = await prisma.pesananBelanja.findMany({
      where: { status: 'MENUNGGU' },
      orderBy: { id: 'desc' },
      include: {
        PesananItem: {
          include: {
            Toko: {
              select: { nama: true },
            },
          },
        },
      },
    })

    if (orders.length === 0) {
      return 'Tidak ada pesanan yang sedang menunggu pengiriman.'
    }

    const list = orders.map(o => {
      const stores = [
        ...new Set(o.PesananItem.map(item => item.Toko.nama)),
      ]

      const storeText = stores.length > 0
        ? ` ke ${stores.join(', ')}`
        : ''

      return `#${o.id}${storeText} (${o.tanggal.toISOString().slice(0, 10)})`
    }).join(', ')

    return `Ada ${orders.length} pesanan menunggu: ${list}.`
  }

  if (q.includes('masuk') || q.includes('terima')) {
    const masuk = await prisma.restock.findMany({
      orderBy: { id: 'desc' },
      take: 3,
      include: {
        Toko: {
          select: { nama: true },
        },
      },
    })

    if (masuk.length === 0) {
      return 'Belum ada catatan barang masuk.'
    }

    const list = masuk
      .map(m => `#${m.id} dari ${m.Toko.nama} (${m.tanggal.toISOString().slice(0, 10)})`)
      .join(', ')

    return `Catatan barang masuk terbaru: ${list}.`
  }

  if (
    q.includes('pakai') ||
    q.includes('digunakan') ||
    q.includes('keluar')
  ) {
    const pakai = await prisma.pengambilan.findMany({
      orderBy: { id: 'desc' },
      take: 3,
      include: {
        BahanBaku: {
          select: { nama: true },
        },
      },
    })

    if (pakai.length === 0) {
      return 'Belum ada catatan barang digunakan.'
    }

    const list = pakai
      .map(p => `#${p.id} ${p.BahanBaku.nama} (${p.tanggal.toISOString().slice(0, 10)})`)
      .join(', ')

    return `Catatan pemakaian barang terbaru: ${list}.`
  }

  if (q.includes('toko') || q.includes('supplier')) {
    const tokos = await prisma.toko.findMany({
      orderBy: { nama: 'asc' },
      select: { nama: true },
    })

    if (tokos.length === 0) {
      return 'Belum ada toko/supplier terdaftar.'
    }

    const list = tokos.map(t => t.nama).join(', ')

    return `Toko/supplier terdaftar (${tokos.length}): ${list}.`
  }

  const [bahans, totalMenunggu] = await Promise.all([
    prisma.bahanBaku.findMany({
      where: { aktif: true },
      select: {
        stokTotal: true,
        stokMinimum: true,
      },
    }),
    prisma.pesananBelanja.count({
      where: { status: 'MENUNGGU' },
    }),
  ])

  const totalMenipis = bahans.filter(
    b => Number(b.stokTotal) <= Number(b.stokMinimum)
  ).length

  return `Ringkasan dapur saat ini: ${bahans.length} jenis barang (${totalMenipis} menipis), dan ${totalMenunggu} pesanan menunggu. Coba tanya tentang "stok menipis", "pesanan", "barang masuk", "barang digunakan", atau "toko".`
}

export async function handleChat(
  method: string,
  segments: string[],
  req: IncomingMessage,
  res: ServerResponse,
  userId: number
): Promise<boolean> {
  if (
    method !== 'POST' ||
    segments.length !== 1 ||
    segments[0] !== 'chat'
  ) {
    return false
  }


  const body = await readJson<{ pesan?: unknown; conversationId?: unknown }>(req)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Body chat harus berupa objek JSON')
  }
  const pesan = requireNonEmptyString(body.pesan, 'Pesan')
  if (pesan.length > 1000) throw new HttpError(400, 'Pesan maksimal 1000 karakter')
  const conversation = body.conversationId ?? 'default'
  if (typeof conversation !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(conversation)) {
    throw new HttpError(400, 'ID percakapan tidak valid')
  }
  const requestId = randomUUID()
  res.setHeader('X-Request-ID', requestId)
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Access-Control-Expose-Headers', 'X-Request-ID')
  const started = Date.now()
  try {
    const result = await withConversation(userId, conversation, async context => {
      const signal = AbortSignal.timeout(22000)
      const decision = await interpret(pesan, context.messages, requestId, signal)
      const data = await answerAction(decision, pesan, requestId, signal)
      context.messages = [...context.messages, pesan.slice(0, 500)].slice(-6)
      return { ...data, action: decision.action }
    })
    sendJson(res, 200, { ...result, conversationId: conversation, requestId })
    console.info(JSON.stringify({ event: 'ae_chat', requestId, userId,
      action: result.action, elapsedMs: Date.now() - started, status: 200 }))
  } catch (error) {
    console.warn(JSON.stringify({ event: 'ae_chat', requestId, userId,
      elapsedMs: Date.now() - started, status: 503,
      reason: error instanceof Error ? error.name : 'Error' }))
    sendJson(res, 503, {
      jawaban: 'Layanan asisten sedang tidak tersedia. Coba lagi atau gunakan menu Pesanan.',
      outcome: 'unavailable', requestId, conversationId: conversation,
    })
  }
  return true
}

async function answerAction(
  decision: { action: string; message: string; source_type?: string },
  original: string, requestId: string, signal: AbortSignal,
): Promise<Record<string, unknown>> {
  const { action, message } = decision
  const reply = (jawaban: string) => ({ jawaban, dataLabel: 'caller_context' })
  if (['catalog', 'available', 'empty', 'low', 'stock', 'supplier', 'forecast', 'draft'].includes(action)) {
    const materials = await prisma.bahanBaku.findMany({
      orderBy: { nama: 'asc' }, include: { BahanToko: { include: { Toko: true } } },
    })
    const key = (value: string) => value.normalize('NFKC').toLowerCase().trim()
    const matches = materials.filter(item => key(item.nama).includes(key(message))
      || (message.length > 2 && key(message).includes(key(item.nama))))
    if (action === 'draft') {
      if (!materials.length) return reply('Master bahan masih kosong. Tambahkan bahan sebelum membuat draft.')
      const generated = await callAe('procurement/generate', {
        message: message || original,
        catalog: materials.map(item => ({
          id_bahan: materialUuid(item.id), nama_bahan: item.nama, satuan: item.satuan,
          aliases: [item.nama],
        })),
        recipes: [], supplier_offers: [],
      }, requestId, signal)
      const ids = new Map(materials.map(item => [materialUuid(item.id), item.id]))
      const items = generated.draft_items
      if (!Array.isArray(items) || items.some(item => !ids.has(item.id_bahan))) {
        throw new Error('Bahan draft invalid')
      }
      const names = new Map(materials.map(item => [materialUuid(item.id), item.nama]))
      const details = items.map(item =>
        '• ' + names.get(item.id_bahan) + ': ' + item.quantity + ' ' + item.unit,
      )
      const answer = [String(generated.assistant_message || 'Periksa rincian draft belanja.'),
        ...details, ...(items.length ? ['Harga dan toko perlu dikonfirmasi sebelum membuat pesanan.'] : []),
      ].join('\n')
      return { ...reply(answer),
        outcome: generated.outcome,
        draft: { ...generated, draft_items: items.map(item => ({ ...item, bahanId: ids.get(item.id_bahan) })) },
      }
    }
    if (action === 'supplier') {
      if (!message) return reply('Untuk bahan apa kamu ingin mencari supplier terdaftar?')
      const candidates = await publicCandidates(message, requestId, signal)
      const registered = matches.map(item => item.nama + ': ' + (
        item.BahanToko.map(link => link.Toko.nama).join(', ') || 'belum memiliki supplier terkait'
      )).join('\n')
      return { jawaban: (registered || 'Belum ada relasi supplier untuk bahan ini di Master Bahan.')
        + candidates, dataLabel: candidates ? 'caller_context_and_public_directory_snapshot' : 'caller_context' }
    }
    let rows = materials
    if (action === 'stock') {
      if (!message) return reply('Stok bahan apa yang ingin dicek?')
      rows = matches
    }
    if (action === 'available') rows = rows.filter(item => Number(item.stokTotal) > 0)
    if (action === 'empty') rows = rows.filter(item => Number(item.stokTotal) === 0)
    if (action === 'low' || action === 'forecast') rows = rows.filter(
      item => Number(item.stokTotal) <= Number(item.stokMinimum),
    )
    if (action === 'forecast') {
      const projection = await callAe('stock/forecast', {
        material_names: materials.map(item => item.nama), limit: 8, horizon_hari: 7,
      }, requestId, signal)
      return { ...reply(formatStock(rows, action)), forecast: projection,
        jawaban: formatStock(rows, action) + '\n\nPrediksi 7 hari memakai histori simulasi.'
          + (Array.isArray(projection.items) ? projection.items.map((item: any) =>
            '\n• ' + item.nama_bahan + ': saran beli simulasi ' + item.rekomendasi_beli + ' ' + item.satuan
          ).join('') : ''),
      }
    }
    return reply(formatStock(rows, action))
  }
  const legacy: Record<string, string> = { orders: 'pesanan', incoming: 'masuk', usage: 'digunakan' }
  if (legacy[action]) return reply(await replyFromDatabase(legacy[action]))
  if (action === 'knowledge' || action === 'menu_impact' || action === 'menu_list') {
    const knowledge = await callAe('assistant/knowledge', {
      message: message || original,
      source_type: decision.source_type || (action === 'menu_impact' || action === 'menu_list' ? 'recipe' : 'knowledge'),
    }, requestId, signal)
    if (typeof knowledge.answer !== 'string') throw new Error('Jawaban AE invalid')
    const label = knowledge.data_label === 'synthetic_demo' ? 'Data simulasi.\n' : ''
    return { jawaban: label + knowledge.answer, sources: knowledge.sources || [],
      dataLabel: knowledge.data_label, aeRequestId: knowledge.request_id }
  }
  const answers: Record<string, string> = {
    greeting: 'Halo! Saya bisa cek stok aktual, cari supplier, atau bantu buat draft belanja.',
    menu_sales: 'Data penjualan menu belum tersedia untuk menentukan menu terlaris.',
    telegram: 'Tinjau draft di menu Pesanan dan konfirmasikan pengiriman melalui alur yang tersedia.',
    clarify: 'Bisa jelaskan bahan, menu, atau kebutuhan belanja yang ingin dibantu?',
    out_of_scope: 'Saya membantu pengadaan bahan, stok, resep, dan supplier restoran.',
  }
  if (answers[action]) return reply(answers[action])
  throw new Error('Layanan interpretasi tidak tersedia')
}

function formatStock(
  rows: { nama: string; stokTotal: unknown; stokMinimum: unknown; satuan: string }[], action: string,
): string {
  if (!rows.length) {
    if (action === 'low' || action === 'forecast') return 'Stok aktual masih di atas minimum. Belum ada restock mendesak.'
    if (action === 'empty') return 'Tidak ada bahan dengan stok nol.'
    if (action === 'stock') return 'Bahan tersebut belum ditemukan di Master Bahan.'
    return 'Belum ada bahan yang memenuhi kriteria.'
  }
  return 'Stok aktual dari database:\n' + rows.map(item =>
    '• ' + item.nama + ': ' + item.stokTotal + ' ' + item.satuan
      + ' (minimum ' + item.stokMinimum + ' ' + item.satuan + ')',
  ).join('\n')
}
