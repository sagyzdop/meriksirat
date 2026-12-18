import { rateLimit } from '@/lib/ratelimit'
import type { Update } from './types'

export interface WebhookCheckOptions {
  request: Request
  expectedSecret: string | undefined
  secretName: string
  rateLimitBinding: string
  shouldDrop?: (update: Update) => boolean
}

export type WebhookCheckResult =
  { ok: true; update: Update } | { ok: false; response: Response }

export function extractUpdateChatId(update: Update): number | undefined {
  return (
    update.message?.chat?.id ??
    update.callback_query?.message?.chat?.id ??
    update.callback_query?.from?.id
  )
}

export async function receiveTelegramWebhook(
  options: WebhookCheckOptions
): Promise<WebhookCheckResult> {
  const headerSecret = options.request.headers.get(
    'x-telegram-bot-api-secret-token'
  )

  if (!options.expectedSecret) {
    console.error(`${options.secretName} is not configured; rejecting webhook`)
    return {
      ok: false,
      response: new Response('Misconfigured', { status: 500 }),
    }
  }

  if (headerSecret !== options.expectedSecret) {
    console.warn(`Unauthorized webhook attempt (${options.secretName})`)
    return {
      ok: false,
      response: new Response('Unauthorized', { status: 401 }),
    }
  }

  let update: Update
  try {
    update = (await options.request.json()) as Update
  } catch {
    return { ok: false, response: new Response('Bad Request', { status: 400 }) }
  }

  if (options.shouldDrop?.(update)) {
    return { ok: false, response: new Response('OK', { status: 200 }) }
  }

  const chatId = extractUpdateChatId(update)
  if (chatId) {
    const rl = await rateLimit(
      options.request.headers,
      options.rateLimitBinding,
      `chat:${chatId}`
    )
    if (!rl.allowed) {
      console.warn(
        `Telegram update rate limit exceeded for chat ${chatId} (${options.rateLimitBinding})`
      )
      return {
        ok: false,
        response: new Response('Too Many Requests', { status: 429 }),
      }
    }
  }

  return { ok: true, update }
}
