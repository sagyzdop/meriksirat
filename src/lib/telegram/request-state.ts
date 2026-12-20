import { and, eq, lt, lte } from 'drizzle-orm'
import type { Database } from '@/db'
import { appState } from '@/db/schema'

const HOUR = 3600
export const CUSTOMER_SESSION_TTL = HOUR
export const MESSAGE_ROUTE_TTL = 90 * 24 * HOUR

const expiry = (now: Date, seconds: number) =>
  new Date(now.getTime() + seconds * 1000)

export async function readRequestState<T>(
  database: Database,
  key: string,
  now = new Date()
): Promise<T | null> {
  const row = await database
    .select({ value: appState.value, expiresAt: appState.expiresAt })
    .from(appState)
    .where(and(eq(appState.key, key), eq(appState.part, 0)))
    .get()
  if (!row || (row.expiresAt && row.expiresAt <= now)) return null
  return JSON.parse(row.value) as T
}

type StateEntry = { key: string; value: unknown; ttl: number }

function stateUpsert(database: Database, entry: StateEntry, now: Date) {
  const contents = {
    value: JSON.stringify(entry.value),
    expiresAt: expiry(now, entry.ttl),
  }
  return database
    .insert(appState)
    .values({ key: entry.key, part: 0, ...contents })
    .onConflictDoUpdate({
      target: [appState.key, appState.part],
      set: contents,
    })
}

export async function writeRequestState(
  database: Database,
  key: string,
  value: unknown,
  ttl: number,
  now = new Date()
): Promise<void> {
  await stateUpsert(database, { key, value, ttl }, now)
}

export async function writeRequestStates(
  database: Database,
  entries: [StateEntry, ...StateEntry[]],
  now = new Date()
): Promise<void> {
  const [first, ...rest] = entries.map((entry) =>
    stateUpsert(database, entry, now)
  )
  await database.batch([first, ...rest])
}

export async function deleteRequestState(database: Database, key: string) {
  await database.delete(appState).where(eq(appState.key, key))
}

async function claim(
  database: Database,
  key: string,
  token: string,
  now: Date,
  ttl: number
) {
  const contents = { value: JSON.stringify(token), expiresAt: expiry(now, ttl) }
  const result = await database
    .insert(appState)
    .values({ key, part: 0, ...contents })
    .onConflictDoUpdate({
      target: [appState.key, appState.part],
      set: contents,
      setWhere: lte(appState.expiresAt, now),
    })
    .returning({ key: appState.key })
  return result.length === 1
}

async function release(database: Database, key: string, token: string) {
  await database
    .delete(appState)
    .where(
      and(eq(appState.key, key), eq(appState.value, JSON.stringify(token)))
    )
}

export class TelegramUpdateBusy extends Error {}

export async function processTelegramUpdate(
  database: Database,
  bot: 'customer' | 'member',
  chat: string,
  updateId: number,
  handle: () => Promise<void>,
  now = new Date()
): Promise<void> {
  const updateKey = `telegram-update:${bot}:${updateId}`
  const lockKey = `telegram-chat-lock:${bot}:${chat}`
  const token = crypto.randomUUID()
  if ((await readRequestState(database, updateKey, now)) === 'done') return
  if (!(await claim(database, lockKey, token, now, 120))) {
    throw new TelegramUpdateBusy('Chat is busy')
  }
  try {
    if ((await readRequestState(database, updateKey, now)) === 'done') return
    if (!(await claim(database, updateKey, token, now, 120))) {
      throw new TelegramUpdateBusy('Update is busy')
    }
    try {
      await handle()
      await writeRequestState(database, updateKey, 'done', 7 * 24 * HOUR, now)
      await database.delete(appState).where(lt(appState.expiresAt, now))
    } catch (error) {
      await release(database, updateKey, token)
      throw error
    }
  } finally {
    await release(database, lockKey, token)
  }
}
