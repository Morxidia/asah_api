import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export type CartDecisionItem = { material: string; quantity?: number; unit?: string; supplier?: string }

export type Decision = {
  action: string
  message: string
  clarification?: string
  source_type?: string
  routing_source?: string
  routing_provider?: string
  cart_item?: CartDecisionItem
  cart_items?: CartDecisionItem[]
}
export type PendingBatch = { parts: string[]; missingIndex: number; material: string; unit: string; expiresAt: number }

export type SupplierOffer = { version: number; choices: { itemId: number; supplierId: number }[]; expiresAt: number }

export type Context = {
  availabilityOffset?: number
  messages: string[]
  turns?: { user: string; assistant: string }[]
  language?: "id" | "en"
  cartItems?: { material: string; quantity: string; unit: string; supplier: string | null }[]
  previousAssistantReply?: string
  previousAction?: string
  pendingPurchase?: string[]
  supplierMaterials?: string[]
  supplierView?: 'operational' | 'public'
  pendingBatch?: PendingBatch
  supplierOffer?: SupplierOffer
  forecastMaterials?: string[]
  recipeDraft?: { name: string; quantity: number; unit: string; supplier_name: string | null }[]
  recipeDraftImported?: boolean
  lastDraft?: string
  telegram?: { requestId?: number; id: string; code: string; expiresAt: number }
}
const actions = new Set([
  'catalog', 'available', 'safe', 'empty', 'low', 'stock', 'menu_impact', 'menu_list',
  'supplier', 'orders', 'incoming', 'usage', 'draft', 'knowledge', 'forecast',
  'menu_sales', 'greeting', 'telegram', 'clarify', 'out_of_scope', 'unavailable',
  'cart_add', 'cart_remove', 'cart_update', 'cart_show', 'cart_telegram', 'cart_apply_supplier_offer', 'cart_import_recipe', 'cart_submit_request',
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
      if (Number.isSafeInteger(saved.availabilityOffset) && saved.availabilityOffset >= 0) context.availabilityOffset = saved.availabilityOffset
      if (Array.isArray(saved.messages)) {
        context.messages = saved.messages.filter((item: unknown) => typeof item === 'string').slice(-6)
      }
      if (Array.isArray(saved.turns)) context.turns = saved.turns.filter((t: any) => typeof t?.user === 'string' && typeof t?.assistant === 'string').slice(-6).map((t: any) => ({user:t.user.slice(0,500),assistant:t.assistant.slice(0,1200)}))
      if (saved.language === 'en' || saved.language === 'id') context.language = saved.language
      if (typeof saved.previousAssistantReply === 'string') {
        context.previousAssistantReply = saved.previousAssistantReply.slice(0, 1200)
      }
      if (actions.has(saved.previousAction) || saved.previousAction === 'forecast_demo') {
        context.previousAction = saved.previousAction
      }
      if (Array.isArray(saved.pendingPurchase)) {
        context.pendingPurchase = saved.pendingPurchase.filter(
          (item: unknown): item is string => typeof item === 'string' && item.length > 0 && item.length <= 150,
        ).slice(0, 6)
      }
      if (Array.isArray(saved.supplierMaterials)) {
        context.supplierMaterials = saved.supplierMaterials
          .filter((name: unknown): name is string => typeof name === 'string' && name.length > 0 && name.length <= 150)
          .slice(0, 8)
      }
      if (saved.supplierView === 'public' || saved.supplierView === 'operational') context.supplierView = saved.supplierView
      const batch = saved.pendingBatch
      if (Array.isArray(batch?.parts) && batch.parts.length >= 2 && batch.parts.length <= 10
        && batch.parts.every((part: unknown) => typeof part === 'string' && part.length > 0 && part.length <= 500)
        && Number.isInteger(batch.missingIndex) && batch.missingIndex >= 0 && batch.missingIndex < batch.parts.length
        && typeof batch.material === 'string' && typeof batch.unit === 'string' && batch.expiresAt > Date.now()) {
        context.pendingBatch = batch
      }
      const offer = saved.supplierOffer
      if (offer?.expiresAt > Date.now() && Number.isSafeInteger(offer.version) && Array.isArray(offer.choices)
        && offer.choices.length <= 30 && offer.choices.every((choice: SupplierOffer['choices'][number]) =>
          choice && Number.isSafeInteger(choice.itemId) && Number.isSafeInteger(choice.supplierId))) {
        context.supplierOffer = offer
      }
      if (Array.isArray(saved.forecastMaterials)) {
        context.forecastMaterials = saved.forecastMaterials.filter(
          (name: unknown) => typeof name === 'string' && name.length > 0 && name.length <= 150,
        ).slice(0, 8)
      }
      if (Array.isArray(saved.recipeDraft) && saved.recipeDraft.length <= 100
        && saved.recipeDraft.every((item: any) => typeof item.name === 'string' && item.name.length <= 150
          && Number.isFinite(item.quantity) && item.quantity > 0 && typeof item.unit === 'string')) {
        context.recipeDraft = saved.recipeDraft
        context.recipeDraftImported = saved.recipeDraftImported === true
      }
      if (typeof saved.lastDraft === 'string') context.lastDraft = saved.lastDraft
      if (typeof saved.telegram?.id === 'string' && typeof saved.telegram.code === 'string'
        && Number.isFinite(saved.telegram.expiresAt) && saved.telegram.expiresAt > Date.now()) {
        context.telegram = saved.telegram
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    const result = await operation(context)
    delete context.cartItems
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
  message: string, context: Context, requestId: string, signal: AbortSignal, purchaseParts?: string[],
): Promise<Decision> {
  const payload = {
    ...(process.env.GENAI_INTERPRET_CONTEXT_V2 === '1' ? {
      conversation_turns: context.turns ?? [],
      cart_context: context.cartItems?.slice(0, 100) ?? [],
      pending_materials: context.pendingPurchase ?? [],
      reply_language: context.language ?? 'id',
    } : {}),
    message, recent_requests: context.messages, routing_mode: 'actions', cart_enabled: true, public_supplier_directory: true,
    has_recipe_draft: Boolean(context.recipeDraft?.length),
    has_supplier_offer: Boolean(context.supplierOffer && context.supplierOffer.expiresAt > Date.now()),
    ...(purchaseParts?.length ? { purchase_parts: purchaseParts } : {}),
    ...(context.previousAssistantReply ? { previous_assistant_reply: context.previousAssistantReply } : {}),
    ...(context.previousAction ? { previous_action: context.previousAction === 'forecast_demo' ? 'forecast' : context.previousAction } : {}),
    ...(context.forecastMaterials?.length ? { forecast_materials: context.forecastMaterials } : {}),
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await callAe('assistant/interpret', payload, requestId, signal)
    if (actions.has(result.action) && result.action !== 'unavailable' && typeof result.message === 'string') {
      return result as Decision
    }
    if (signal.aborted) break
  }
  throw new RoutingUnavailableError()
}

export class RoutingUnavailableError extends Error {
  constructor() {
    super('AE did not return a usable chat action')
    this.name = 'RoutingUnavailableError'
  }
}

export function materialUuid(id: number): string {
  const hex = createHash('sha256').update('sultaf:bahan:' + id).digest('hex')
  return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-5' + hex.slice(13, 16)
    + '-a' + hex.slice(17, 20) + '-' + hex.slice(20, 32)
}
