import type { InlineKeyboardMarkup, Message, TelegramFile } from './types'

export const MAX_TELEGRAM_FILE_BYTES = 20 * 1024 * 1024

async function callAPI<T = unknown>(
  token: string,
  method: string,
  data: Record<string, unknown> = {}
): Promise<T> {
  const url = `https://api.telegram.org/bot${token}/${method}`
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })

  const result = (await response.json()) as {
    ok: boolean
    description?: string
    result: T
  }

  if (!result.ok) {
    throw new Error(
      `Telegram API error: ${result.description || 'Unknown error'}`
    )
  }

  return result.result
}

export type SendMessageExtra = {
  parse_mode?: string
  disable_web_page_preview?: boolean
  reply_markup?: Record<string, unknown> | InlineKeyboardMarkup
  caption?: string
  reply_parameters?: {
    message_id: number
    allow_sending_without_reply?: boolean
  }
}

export type UploadMediaMethod =
  | 'sendPhoto'
  | 'sendDocument'
  | 'sendVideo'
  | 'sendAudio'
  | 'sendVoice'
  | 'sendAnimation'
  | 'sendVideoNote'
  | 'sendSticker'

export class TelegramAPI {
  constructor(private token: string) {}

  async sendMessage(
    chatId: number | string,
    text: string,
    extra?: SendMessageExtra
  ): Promise<Message> {
    return await callAPI<Message>(this.token, 'sendMessage', {
      chat_id: chatId,
      text,
      ...extra,
    })
  }

  async sendPhoto(
    chatId: number | string,
    photo: string,
    extra?: SendMessageExtra
  ): Promise<Message> {
    return await callAPI<Message>(this.token, 'sendPhoto', {
      chat_id: chatId,
      photo,
      ...extra,
    })
  }

  async editMessageText(
    chatId: number | string,
    messageId: number | string,
    text: string,
    extra?: SendMessageExtra
  ): Promise<Message | boolean> {
    return await callAPI<Message | boolean>(this.token, 'editMessageText', {
      chat_id: chatId,
      message_id: Number(messageId),
      text,
      ...extra,
    })
  }

  async editMessageReplyMarkup(
    chatId: number | string,
    messageId: number | string,
    replyMarkup?: InlineKeyboardMarkup
  ): Promise<Message | boolean> {
    return await callAPI<Message | boolean>(
      this.token,
      'editMessageReplyMarkup',
      {
        chat_id: chatId,
        message_id: Number(messageId),
        reply_markup: replyMarkup ?? { inline_keyboard: [] },
      }
    )
  }

  async answerCallbackQuery(
    callbackQueryId: string,
    extra?: { text?: string; show_alert?: boolean }
  ): Promise<boolean> {
    return await callAPI<boolean>(this.token, 'answerCallbackQuery', {
      callback_query_id: callbackQueryId,
      ...extra,
    })
  }

  async setMessageReaction(
    chatId: number | string,
    messageId: number | string,
    emoji: string
  ): Promise<boolean> {
    return await callAPI<boolean>(this.token, 'setMessageReaction', {
      chat_id: chatId,
      message_id: Number(messageId),
      reaction: [{ type: 'emoji', emoji }],
    })
  }

  async getFile(fileId: string): Promise<TelegramFile> {
    return await callAPI<TelegramFile>(this.token, 'getFile', {
      file_id: fileId,
    })
  }

  async downloadFile(filePath: string): Promise<ArrayBuffer> {
    const url = `https://api.telegram.org/file/bot${this.token}/${filePath}`
    const response = await fetch(url)
    if (!response.ok) {
      throw new Error(`Telegram file download failed: ${response.status}`)
    }
    const contentLength = Number(response.headers.get('content-length') || 0)
    if (contentLength > MAX_TELEGRAM_FILE_BYTES) {
      throw new Error('Telegram file exceeds 20 MB limit')
    }
    if (!response.body) throw new Error('Telegram download has no body')
    const reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    try {
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > MAX_TELEGRAM_FILE_BYTES) {
          await reader.cancel()
          throw new Error('Telegram file exceeds 20 MB limit')
        }
        chunks.push(value)
      }
    } finally {
      reader.releaseLock()
    }
    const joined = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) {
      joined.set(chunk, offset)
      offset += chunk.byteLength
    }
    return joined.buffer
  }

  async sendMediaUpload(
    method: UploadMediaMethod,
    chatId: number | string,
    fieldName: string,
    file: Blob,
    filename: string,
    extra?: SendMessageExtra
  ): Promise<Message> {
    const form = new FormData()
    form.set('chat_id', String(chatId))
    form.set(fieldName, file, filename)
    if (extra?.caption) form.set('caption', extra.caption)
    if (extra?.parse_mode) form.set('parse_mode', extra.parse_mode)
    if (extra?.reply_markup) {
      form.set('reply_markup', JSON.stringify(extra.reply_markup))
    }
    if (extra?.reply_parameters) {
      form.set('reply_parameters', JSON.stringify(extra.reply_parameters))
    }

    const url = `https://api.telegram.org/bot${this.token}/${method}`
    const response = await fetch(url, { method: 'POST', body: form })
    const result = (await response.json()) as {
      ok: boolean
      description?: string
      result: Message
    }
    if (!result.ok) {
      throw new Error(
        `Telegram API error: ${result.description || 'Unknown error'}`
      )
    }
    return result.result
  }

  async setMyCommands(
    commands: Array<{ command: string; description: string }>
  ) {
    return await callAPI(this.token, 'setMyCommands', {
      commands,
    })
  }
}
