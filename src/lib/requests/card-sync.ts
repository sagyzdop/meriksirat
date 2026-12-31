import { and, asc, eq, inArray } from 'drizzle-orm'
import { db } from '@/db'
import { photoRequest, requestPhotographer, user } from '@/db/schema'
import { TelegramAPI } from '@/lib/telegram/api'
import { formatUserDisplayName } from '@/lib/utils'
import { formatRequestCard, requestCardReplyMarkup } from './format'
import { derivePhotoRequestStatus } from './status'

export interface RequestPhotographerRow {
  slotId: number
  userId: string
  handle: string
  displayName: string
  telegramChatId: string | null
  telegramUsername: string | null
  deadline: Date | null
  assignedAt: Date
  replacementToUserId: string | null
}

export interface RequestWithPhotographers {
  request: typeof photoRequest.$inferSelect
  photographers: RequestPhotographerRow[]
}

export function formatPhotographerHandle(u: {
  telegramUsername?: string | null
  firstName?: string | null
  lastName?: string | null
  name?: string | null
}): string {
  const clean = u.telegramUsername?.replace(/^@/, '').trim()
  if (clean) return `@${clean}`
  return formatUserDisplayName(u)
}

export async function loadRequestWithPhotographers(
  d1: D1Database,
  requestId: number
): Promise<RequestWithPhotographers | null> {
  const database = db(d1)
  const req = await database
    .select()
    .from(photoRequest)
    .where(eq(photoRequest.id, requestId))
    .limit(1)
    .then((rows) => rows[0])

  if (!req) return null

  const rows = await database
    .select({
      slotId: requestPhotographer.id,
      userId: requestPhotographer.photographerUserId,
      deadline: requestPhotographer.deadline,
      assignedAt: requestPhotographer.assignedAt,
      replacementToUserId: requestPhotographer.replacementToUserId,
      name: user.name,
      firstName: user.firstName,
      lastName: user.lastName,
      telegramUsername: user.telegramUsername,
      telegramChatId: user.telegramChatId,
    })
    .from(requestPhotographer)
    .innerJoin(user, eq(requestPhotographer.photographerUserId, user.id))
    .where(
      and(
        eq(requestPhotographer.requestId, requestId),
        eq(requestPhotographer.status, 'assigned')
      )
    )
    .orderBy(asc(requestPhotographer.assignedAt), asc(requestPhotographer.id))

  return {
    request: req,
    photographers: rows.map((row) => ({
      slotId: row.slotId,
      userId: row.userId,
      handle: formatPhotographerHandle(row),
      displayName: formatUserDisplayName(row),
      telegramChatId: row.telegramChatId,
      telegramUsername: row.telegramUsername,
      deadline: row.deadline,
      assignedAt: row.assignedAt,
      replacementToUserId: row.replacementToUserId,
    })),
  }
}

export async function loadPhotographerHandlesByRequestIds(
  d1: D1Database,
  requestIds: number[]
): Promise<Map<number, string[]>> {
  const map = new Map<number, string[]>()
  if (requestIds.length === 0) return map

  const rows = await db(d1)
    .select({
      requestId: requestPhotographer.requestId,
      name: user.name,
      firstName: user.firstName,
      lastName: user.lastName,
      telegramUsername: user.telegramUsername,
    })
    .from(requestPhotographer)
    .innerJoin(user, eq(requestPhotographer.photographerUserId, user.id))
    .where(
      and(
        inArray(requestPhotographer.requestId, requestIds),
        eq(requestPhotographer.status, 'assigned')
      )
    )
    .orderBy(asc(requestPhotographer.assignedAt), asc(requestPhotographer.id))

  for (const row of rows) {
    const list = map.get(row.requestId) ?? []
    list.push(formatPhotographerHandle(row))
    map.set(row.requestId, list)
  }
  return map
}

export interface RequestNotificationEnv {
  meriksirat_d1: D1Database
  TELEGRAM_MEMBER_BOT_TOKEN?: string
  TELEGRAM_CUSTOMER_BOT_TOKEN?: string
}

export async function syncRequestGroupCard(
  env: RequestNotificationEnv,
  requestId: number
): Promise<RequestWithPhotographers | null> {
  const loaded = await loadRequestWithPhotographers(
    env.meriksirat_d1,
    requestId
  )
  if (!loaded) return null

  const { request, photographers } = loaded
  if (
    !request.groupChatId ||
    !request.groupMessageId ||
    !env.TELEGRAM_MEMBER_BOT_TOKEN
  ) {
    return loaded
  }

  const status = derivePhotoRequestStatus({
    cancelledAt: request.cancelledAt,
    completedAt: request.completedAt,
    rejectedAt: request.rejectedAt,
    photographersNeeded: request.photographersNeeded,
    activePhotographerCount: photographers.length,
  })
  const handles = photographers.map((p) => p.handle)
  const memberApi = new TelegramAPI(env.TELEGRAM_MEMBER_BOT_TOKEN)

  await memberApi
    .editMessageText(
      request.groupChatId,
      request.groupMessageId,
      formatRequestCard(request, status, handles),
      {
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_markup: requestCardReplyMarkup(request.id, status),
      }
    )
    .catch((error) => {
      const msg = error instanceof Error ? error.message : String(error)
      if (!msg.includes('message is not modified')) {
        console.warn('Failed to sync request group card:', {
          requestId,
          error: msg,
        })
      }
    })

  return loaded
}

export async function notifyCustomerMessage(
  env: RequestNotificationEnv,
  customerChatId: string,
  htmlText: string
): Promise<void> {
  if (!env.TELEGRAM_CUSTOMER_BOT_TOKEN) return
  const customerApi = new TelegramAPI(env.TELEGRAM_CUSTOMER_BOT_TOKEN)
  await customerApi
    .sendMessage(customerChatId, htmlText, {
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    })
    .catch((error) => {
      console.warn('Failed to notify customer:', {
        customerChatId,
        error: error instanceof Error ? error.message : String(error),
      })
    })
}

export async function notifyMemberMessage(
  env: RequestNotificationEnv,
  memberChatId: string | null | undefined,
  htmlText: string,
  extra?: Parameters<TelegramAPI['sendMessage']>[2]
): Promise<void> {
  if (!env.TELEGRAM_MEMBER_BOT_TOKEN || !memberChatId) return
  const memberApi = new TelegramAPI(env.TELEGRAM_MEMBER_BOT_TOKEN)
  await memberApi
    .sendMessage(memberChatId, htmlText, {
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...extra,
    })
    .catch((error) => {
      console.warn('Failed to notify member:', {
        memberChatId,
        error: error instanceof Error ? error.message : String(error),
      })
    })
}
