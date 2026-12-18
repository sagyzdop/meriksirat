import type { env as workerEnv } from 'cloudflare:workers'
import type { TelegramAPI } from '../api'
import type { CallbackQuery, Chat, Message, Update, User } from '../types'

export interface CustomerBotContext {
  update: Update
  env: typeof workerEnv
  telegram: TelegramAPI
  message?: Message
  callbackQuery?: CallbackQuery
  chat?: Chat
  from?: User
  reply: (text: string, extra?: Record<string, unknown>) => Promise<unknown>
}
