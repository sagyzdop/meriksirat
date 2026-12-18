import { deleteState, readState, writeState } from '@/lib/app-state'
import type { SessionData } from './types'

const SESSION_TTL_SECONDS = 3600

export function botSessionKey(prefix: string, chatId: string): string {
  return `${prefix}:${chatId}`
}

export async function getBotSession<T>(
  prefix: string,
  chatId: string
): Promise<T | null> {
  const raw = await readState(botSessionKey(prefix, chatId))
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

export async function setBotSession<T extends object>(
  prefix: string,
  chatId: string,
  data: T,
  ttlSeconds = SESSION_TTL_SECONDS
): Promise<void> {
  await writeState(
    botSessionKey(prefix, chatId),
    JSON.stringify({
      ...data,
      createdAt: Date.now(),
    }),
    ttlSeconds
  )
}

export async function clearBotSession(
  prefix: string,
  chatId: string
): Promise<void> {
  await deleteState(botSessionKey(prefix, chatId))
}

export async function getSession(chatId: string): Promise<SessionData | null> {
  return await getBotSession<SessionData>('session', chatId)
}

export async function setSession(chatId: string, data: SessionData) {
  await setBotSession('session', chatId, data)
}
