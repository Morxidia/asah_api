import type { IncomingMessage, ServerResponse } from 'node:http'

import { prisma } from '../prisma.ts'
import { readJson, requireNonEmptyString, sendJson } from '../http.ts'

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
  res: ServerResponse
): Promise<boolean> {
  if (
    method !== 'POST' ||
    segments.length !== 1 ||
    segments[0] !== 'chat'
  ) {
    return false
  }

  const body = await readJson<{ pesan?: unknown }>(req)
  const pesan = requireNonEmptyString(body.pesan, 'Pesan')
  const jawaban = await replyFromDatabase(pesan)

  sendJson(res, 200, { jawaban })
  return true
}
