import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

type Decision = { action: string; message: string; source_type?: string }
type Context = { messages: string[] }
const actions = new Set([
  'catalog', 'available', 'empty', 'low', 'stock', 'menu_impact', 'menu_list',
  'supplier', 'orders', 'incoming', 'usage', 'draft', 'knowledge', 'forecast',
  'menu_sales', 'greeting', 'telegram', 'clarify', 'out_of_scope', 'unavailable',
])
const queues = new Map<string, Promise<unknown>>()

export async function withConversation<T>(
  userId: number, conversation: string, operation: (context: Context) => Promise<T>,
): Promise<T> {
  const key = createHash('sha256').update(userId + ':' + conversation).digest('hex')
  const directory = process.env.GENAI_CONTEXT_DIR || '.local_data/chat-context'
  const path = join(directory, key + '.json')
  const previous = queues.get(key) || Promise.resolve()
  const next = previous.catch(() => {}).then(async () => {
    await mkdir(directory, { recursive: true, mode: 0o700 })
    let context: Context = { messages: [] }
    try {
      const saved = JSON.parse(await readFile(path, 'utf8'))
      if (Array.isArray(saved.messages)) {
        context.messages = saved.messages.filter((item: unknown) => typeof item === 'string').slice(-6)
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    const result = await operation(context)
    const temporary = path + '.' + randomUUID() + '.tmp'
    await writeFile(temporary, JSON.stringify(context), { mode: 0o600 })
    await rename(temporary, path)
    return result
  })
  queues.set(key, next)
  try { return await next }
  finally { if (queues.get(key) === next) queues.delete(key) }
}

export async function callAe(
  path: string, body: object, requestId: string, signal: AbortSignal,
): Promise<Record<string, any>> {
  const base = process.env.GENAI_SERVICE_URL?.trim().replace(/\/+$/, '')
  const token = process.env.GENAI_SERVICE_TOKEN?.trim()
  if (!base || !token) throw new Error('AE belum dikonfigurasi')
  const response = await fetch(base + '/api/v1/' + path + '?request_id=' + requestId, {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', 'X-Service-Token': token, 'X-Request-ID': requestId },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error('AE HTTP ' + response.status)
  const value = await response.json()
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Respons AE invalid')
  return value as Record<string, any>
}

export async function interpret(
  message: string, recent: string[], requestId: string, signal: AbortSignal,
): Promise<Decision> {
  const result = await callAe('assistant/interpret', {
    message, recent_requests: recent, routing_mode: 'actions',
  }, requestId, signal)
  if (!actions.has(result.action) || typeof result.message !== 'string') {
    throw new Error('Aksi AE invalid')
  }
  return result as Decision
}

export function materialUuid(id: number): string {
  const hex = createHash('sha256').update('sultaf:bahan:' + id).digest('hex')
  return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-5' + hex.slice(13, 16)
    + '-a' + hex.slice(17, 20) + '-' + hex.slice(20, 32)
}
