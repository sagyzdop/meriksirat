import { describe, expect, it, vi } from 'vitest'
import type { TelegramAPI } from '@/lib/telegram/api'
import {
  customerRouteKey,
  extractRelayMedia,
  memberRouteKey,
  relayMessageContent,
} from '@/lib/telegram/relay'
import type { Message } from '@/lib/telegram/types'

function baseMessage(overrides: Partial<Message> = {}): Message {
  return {
    message_id: 10,
    chat: { id: 123, type: 'private' },
    date: 1700000000,
    ...overrides,
  }
}

describe('relay route keys', () => {
  it('builds deterministic app_state keys for both directions', () => {
    expect(memberRouteKey('-100999', 55)).toBe('msg-route:member:-100999:55')
    expect(customerRouteKey(12345, 77)).toBe('msg-route:customer:12345:77')
  })
})

describe('extractRelayMedia', () => {
  it('picks the largest photo size', () => {
    const msg = baseMessage({
      photo: [
        { file_id: 'small', file_unique_id: 'u1', width: 90, height: 90 },
        {
          file_id: 'large',
          file_unique_id: 'u2',
          width: 1280,
          height: 720,
          file_size: 50000,
        },
      ],
    })
    const media = extractRelayMedia(msg)
    expect(media?.method).toBe('sendPhoto')
    expect(media?.fileId).toBe('large')
    expect(media?.supportsCaption).toBe(true)
  })

  it('marks sticker and video_note as non-captionable', () => {
    const sticker = extractRelayMedia(
      baseMessage({
        sticker: { file_id: 'st1', file_unique_id: 'u1', emoji: '👋' },
      })
    )
    expect(sticker?.method).toBe('sendSticker')
    expect(sticker?.supportsCaption).toBe(false)

    const videoNote = extractRelayMedia(
      baseMessage({
        video_note: { file_id: 'vn1', file_unique_id: 'u2' },
      })
    )
    expect(videoNote?.method).toBe('sendVideoNote')
    expect(videoNote?.supportsCaption).toBe(false)
  })

  it('returns null for text-only messages', () => {
    expect(extractRelayMedia(baseMessage({ text: 'hello' }))).toBeNull()
  })
})

describe('relayMessageContent', () => {
  it('relays escaped text messages with reply parameters', async () => {
    const sendMessage = vi.fn().mockResolvedValue({ message_id: 900 })
    const targetApi = { sendMessage } as unknown as TelegramAPI
    const sourceApi = {} as unknown as TelegramAPI

    const result = await relayMessageContent({
      sourceApi,
      targetApi,
      targetChatId: '-100123',
      message: baseMessage({ text: 'Hi <team> & friends' }),
      headerHtml: '<b>From Alice</b>',
      replyToMessageId: 42,
    })

    expect(result).toEqual({ ok: true, sentMessageIds: [900] })
    expect(sendMessage).toHaveBeenCalledWith(
      '-100123',
      '<b>From Alice</b>\n\nHi &lt;team&gt; &amp; friends',
      expect.objectContaining({
        parse_mode: 'HTML',
        reply_parameters: {
          message_id: 42,
          allow_sending_without_reply: true,
        },
      })
    )
  })

  it('rejects files over 20 MB without downloading', async () => {
    const getFile = vi.fn()
    const result = await relayMessageContent({
      sourceApi: { getFile } as unknown as TelegramAPI,
      targetApi: {} as unknown as TelegramAPI,
      targetChatId: '-100123',
      message: baseMessage({
        document: {
          file_id: 'big',
          file_unique_id: 'u',
          file_size: 25 * 1024 * 1024,
        },
      }),
      headerHtml: '<b>From Alice</b>',
    })

    expect(result).toEqual({ ok: false, reason: 'too_large' })
    expect(getFile).not.toHaveBeenCalled()
  })

  it('splits header and sticker into two messages and tracks both ids', async () => {
    const sourceApi = {
      getFile: vi
        .fn()
        .mockResolvedValue({ file_id: 'st1', file_path: 'stickers/st1.webp' }),
      downloadFile: vi.fn().mockResolvedValue(new ArrayBuffer(8)),
    } as unknown as TelegramAPI
    const targetApi = {
      sendMessage: vi.fn().mockResolvedValue({ message_id: 501 }),
      sendMediaUpload: vi.fn().mockResolvedValue({ message_id: 502 }),
    } as unknown as TelegramAPI

    const result = await relayMessageContent({
      sourceApi,
      targetApi,
      targetChatId: '777',
      message: baseMessage({
        sticker: { file_id: 'st1', file_unique_id: 'u' },
      }),
      headerHtml: '<b>NU Image</b>',
    })

    expect(result).toEqual({ ok: true, sentMessageIds: [501, 502] })
  })

  it('returns unsupported when message has neither text nor supported media', async () => {
    const result = await relayMessageContent({
      sourceApi: {} as unknown as TelegramAPI,
      targetApi: {} as unknown as TelegramAPI,
      targetChatId: '777',
      message: baseMessage(),
      headerHtml: '<b>NU Image</b>',
    })
    expect(result).toEqual({ ok: false, reason: 'unsupported' })
  })
})
