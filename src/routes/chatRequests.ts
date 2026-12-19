import { shoppingTelegram } from './chatLanguage.ts'
import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '../prisma.ts'
import type { AuthUser } from '../auth.ts'
import { callAe } from './chatAe.ts'
import type { Context } from './chatAe.ts'
import { readCart, cartText, telegramPreviewText } from './chatCart.ts'

export async function submitCart(userId: number, conversationId: string) {
  const result = await prisma.$transaction(async tx => {
    const cart = await tx.chatCart.findUnique({
      where: { userId_conversationId: { userId, conversationId } },
      include: { items: { orderBy: { id: 'asc' } } },
    })
    if (!cart?.items.length) return null
    const text = telegramPreviewText(cartText(cart))
    return tx.chatPurchaseRequest.upsert({
      where: { userId_conversationId_cartVersion: { userId, conversationId, cartVersion: cart.version } },
      update: {},
      create: { userId, conversationId, cartVersion: cart.version,
        snapshot: { text, items: cart.items } as unknown as Prisma.InputJsonValue },
    })
  })
  return result
    ? { action: 'request_submitted', outcome: 'pending_approval',
      jawaban: 'Draft belanja #' + result.id + ' sudah diajukan ke Manajemen. Telegram baru dikirim setelah disetujui dan dikonfirmasi Manajemen. Status ' + result.status
        + '. Manajemen dapat mengetik “lihat pengajuan koki”, lalu “setujui pengajuan ' + result.id + '” atau “tolak pengajuan ' + result.id + '”.' }
    : { action: 'request_submitted', outcome: 'needs_clarification', jawaban: 'Keranjang masih kosong. Masukkan draft atau bahan terlebih dahulu.' }
}

export async function reviewCommand(message: string, user: Pick<AuthUser, 'id' | 'role'>,
  context: Context, requestId: string, signal: AbortSignal) {
  message = message.trim().replace(/^(?:please |tolong )/iu, '').replace(/^(?:show|list) (?:chef )?requests[.!?]?$/iu, 'lihat pengajuan koki').replace(/^(approve|reject|view) request/iu, (_, verb: string) => ({approve:'setujui',reject:'tolak',view:'lihat'}[verb.toLowerCase()] + ' pengajuan'))
  if (/^(?:lihat|cek|daftar|tampilkan)\s+pengajuan(?:\s+(?:koki|belanja|saya))?[.!?]?$/iu.test(message)) {
    const requests = await prisma.chatPurchaseRequest.findMany({
      where: user.role === 'MANAJEMEN' ? { status: 'PENDING' } : { userId: user.id },
      orderBy: { id: 'desc' }, take: 10,
    })
    return { action: 'requests', jawaban: requests.length
      ? requests.map(r => '#' + r.id + ' · ' + r.status + '\n' + (r.snapshot as {text:string}).text).join('\n\n')
      : 'Belum ada pengajuan yang sesuai.' }
  }
  const match = /^(setujui|acc|tolak|lihat)\s+pengajuan\s+#?(\d+)[.!?]?$/iu.exec(message)
  if (!match) return null
  const id = Number(match[2])
  const request = await prisma.chatPurchaseRequest.findUnique({ where: { id } })
  if (!request || (user.role !== 'MANAJEMEN' && request.userId !== user.id)) {
    return { action: 'requests', jawaban: 'Pengajuan tidak ditemukan.' }
  }
  if (match[1].toLowerCase() === 'lihat') return { action: 'requests', jawaban: '#' + id + ' · ' + request.status + '\n' + (request.snapshot as {text:string}).text }
  if (user.role !== 'MANAJEMEN') return { action: 'requests', outcome: 'needs_approval', jawaban: 'Persetujuan pengajuan dilakukan Manajemen.' }
  const status = match[1].toLowerCase() === 'tolak' ? 'REJECTED' : 'APPROVED'
  const updated = await prisma.chatPurchaseRequest.updateMany({
    where: { id, status: 'PENDING' }, data: { status, reviewedBy: user.id, reviewedAt: new Date() },
  })
  if (!updated.count) return { action: 'requests', jawaban: 'Pengajuan #' + id + ' sudah ' + request.status + '. Untuk melihatnya, ketik “lihat pengajuan ' + id + '”.' }
  if (status === 'REJECTED') return { action: 'requests', outcome: 'rejected', jawaban: 'Pengajuan #' + id + ' ditolak.' }
  const saved = request.snapshot as unknown as {text:string; items?: Parameters<typeof shoppingTelegram>[0]}
  const text = saved.items?.length ? telegramPreviewText(shoppingTelegram(saved.items, id))
    : 'Pengajuan Koki #' + id + ' · DISETUJUI MANAJEMEN\n' + saved.text
  if (text.length > 4000) return {action:'requests',outcome:'approved',jawaban:'Pengajuan disetujui. Ringkasan melebihi batas Telegram, tinjau rincian pengajuan.'}
  const proposal = await callAe('actions/telegram/preview', { text }, requestId, signal).catch(async error => {
    await prisma.chatPurchaseRequest.updateMany({where:{id,status:'APPROVED',reviewedBy:user.id},
      data:{status:'PENDING',reviewedBy:null,reviewedAt:null}})
    throw error
  })
  if (typeof proposal.id !== 'string' || !/^act_[a-f0-9]{32}$/.test(proposal.id)) throw new Error('Invalid approval preview')
  const code = randomUUID().slice(0,8).toUpperCase()
  context.telegram = {requestId:id,id:proposal.id,code,expiresAt:Date.now()+Math.min(Number(proposal.expires_in_seconds)||300,900)*1000}
  return {action:'telegram',outcome:'needs_confirmation',
    jawaban:'Pengajuan #' + id + ' disetujui.\n\nPratinjau Telegram\n'+text+'\n\nBalas “Konfirmasi Telegram '+code+'” untuk mengirim ke SultafGrup.'}
}
