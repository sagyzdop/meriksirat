import { beforeEach, describe, expect, it, vi } from 'vitest'

const rateLimitMock = vi.fn()

vi.mock('@/lib/ratelimit', () => ({
  rateLimit: (...args: unknown[]) => rateLimitMock(...args),
}))

import { receiveTelegramWebhook } from '@/lib/telegram/webhook'

function makeRequest(body: unknown, secret?: string): Request {
  const headers = new Headers({ 'content-type': 'application/json' })
  if (secret !== undefined) {
    headers.set('x-telegram-bot-api-secret-token', secret)
  }
  return new Request('https://example.com/api/telegram-customer', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

beforeEach(() => {
  rateLimitMock.mockReset()
  rateLimitMock.mockResolvedValue({ allowed: true })
})

describe('receiveTelegramWebhook', () => {
  it('fails closed with 500 when expected secret is not configured', async () => {
    const res = await receiveTelegramWebhook({
      request: makeRequest({ update_id: 1 }, 'abc'),
      expectedSecret: undefined,
      secretName: 'TELEGRAM_CUSTOMER_WEBHOOK_SECRET',
      rateLimitBinding: 'rl_telegram_customer_webhook',
    })
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.response.status).toBe(500)
  })

  it('returns 401 when secret header mismatches', async () => {
    const res = await receiveTelegramWebhook({
      request: makeRequest({ update_id: 1 }, 'wrong'),
      expectedSecret: 'secret',
      secretName: 'TELEGRAM_CUSTOMER_WEBHOOK_SECRET',
      rateLimitBinding: 'rl_telegram_customer_webhook',
    })
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.response.status).toBe(401)
  })

  it('drops filtered updates with 200 before rate limiting', async () => {
    const res = await receiveTelegramWebhook({
      request: makeRequest(
        {
          update_id: 1,
          message: {
            message_id: 1,
            date: 1,
            chat: { id: -100, type: 'supergroup' },
          },
        },
        'secret'
      ),
      expectedSecret: 'secret',
      secretName: 'TELEGRAM_CUSTOMER_WEBHOOK_SECRET',
      rateLimitBinding: 'rl_telegram_customer_webhook',
      shouldDrop: (u) => u.message?.chat.type !== 'private',
    })
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.response.status).toBe(200)
    expect(rateLimitMock).not.toHaveBeenCalled()
  })

  it('returns 429 when rate limiter rejects', async () => {
    rateLimitMock.mockResolvedValueOnce({ allowed: false })
    const res = await receiveTelegramWebhook({
      request: makeRequest(
        {
          update_id: 1,
          message: {
            message_id: 1,
            date: 1,
            chat: { id: 42, type: 'private' },
          },
        },
        'secret'
      ),
      expectedSecret: 'secret',
      secretName: 'TELEGRAM_CUSTOMER_WEBHOOK_SECRET',
      rateLimitBinding: 'rl_telegram_customer_webhook',
    })
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.response.status).toBe(429)
  })

  it('accepts valid updates and rate-limits callback queries by chat id', async () => {
    const res = await receiveTelegramWebhook({
      request: makeRequest(
        {
          update_id: 2,
          callback_query: {
            id: 'cb1',
            from: { id: 99, is_bot: false, first_name: 'A' },
            message: {
              message_id: 5,
              date: 1,
              chat: { id: 77, type: 'private' },
            },
            data: 'creq:list:0',
          },
        },
        'secret'
      ),
      expectedSecret: 'secret',
      secretName: 'TELEGRAM_CUSTOMER_WEBHOOK_SECRET',
      rateLimitBinding: 'rl_telegram_customer_webhook',
    })
    expect(res.ok).toBe(true)
    expect(rateLimitMock).toHaveBeenCalledWith(
      expect.any(Headers),
      'rl_telegram_customer_webhook',
      'chat:77'
    )
  })
})
