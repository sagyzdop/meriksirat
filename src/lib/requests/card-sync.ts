import { and, asc, eq, inArray } from 'drizzle-orm'
import { db } from '@/db'
import { photoRequest, requestAssignment, user } from '@/db/schema'
import { TelegramAPI } from '@/lib/telegram/api'
import { formatUserDisplayName } from '@/lib/utils'
import { formatRequestCard, requestCardReplyMarkup } from './format'
import { derivePhotoRequestStatus } from './status'

export interface AssignedPhotographerInfo {
  assignmentId: number
  userId: string
  handle: string
  displayName: string
  telegramChatId: string | null
  telegramUsername: string | null
  deadline: Date | null
  assignedAt: Date
  replacementToUserId: string | null
}

export interface RequestWithAssignments {
  request: typeof photoRequest.$inferSelect
  assigned: AssignedPhotographerInfo[]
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

export async function loadRequestWithAssignments(
  d1: D1Database,
  requestId: number
): Promise<RequestWithAssignments | null> {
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
      assignmentId: requestAssignment.id,
      userId: requestAssignment.photographerUserId,
      deadline: requestAssignment.deadline,
      assignedAt: requestAssignment.assignedAt,
      replacementToUserId: requestAssignment.replacementToUserId,
      name: user.name,
      firstName: user.firstName,
      lastName: user.lastName,
      telegramUsername: user.telegramUsername,
      telegramChatId: user.telegramChatId,
    })
    .from(requestAssignment)
    .innerJoin(user, eq(requestAssignment.photographerUserId, user.id))
    .where(
      and(
        eq(requestAssignment.requestId, requestId),
        eq(requestAssignment.status, 'assigned')
      )
    )
    .orderBy(asc(requestAssignment.assignedAt), asc(requestAssignment.id))

  return {
    request: req,
    assigned: rows.map((row) => ({
      assignmentId: row.assignmentId,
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

export async function loadAssignedHandlesByRequestIds(
  d1: D1Database,
  requestIds: number[]
): Promise<Map<number, string[]>> {
  const map = new Map<number, string[]>()
  if (requestIds.length === 0) return map

  const rows = await db(d1)
    .select({
      requestId: requestAssignment.requestId,
      name: user.name,
      firstName: user.firstName,
      lastName: user.lastName,
      telegramUsername: user.telegramUsername,
    })
    .from(requestAssignment)
    .innerJoin(user, eq(requestAssignment.photographerUserId, user.id))
    .where(
      and(
        inArray(requestAssignment.requestId, requestIds),
        eq(requestAssignment.status, 'assigned')
      )
    )
    .orderBy(asc(requestAssignment.assignedAt), asc(requestAssignment.id))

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
  TELEGRAM_APPLICATIONS_CHAT_ID?: string
  TELEGRAM_CLUB_CHANNEL_ID?: string
  TELEGRAM_REQUEST_DRY_RUN?: string
  REQUEST_SHARED_PREVIEW?: string
  DEV?: string
}

export async function syncRequestGroupCard(
  env: RequestNotificationEnv,
  requestId: number
): Promise<RequestWithAssignments | null> {
  const loaded = await loadRequestWithAssignments(env.meriksirat_d1, requestId)
  if (!loaded) return null

  const { request, assigned } = loaded
  if (
    !request.groupChatId ||
    !request.groupMessageId ||
    !env.TELEGRAM_MEMBER_BOT_TOKEN ||
    env.REQUEST_SHARED_PREVIEW === 'true' ||
    env.TELEGRAM_REQUEST_DRY_RUN === 'true' ||
    (env.DEV === 'true' && env.TELEGRAM_REQUEST_DRY_RUN !== 'false')
  ) {
    return loaded
  }

  const status = derivePhotoRequestStatus({
    cancelledAt: request.cancelledAt,
    completedAt: request.completedAt,
    rejectedAt: request.rejectedAt,
    photographersNeeded: request.photographersNeeded,
    activeAssignmentCount: assigned.length,
  })
  const handles = assigned.map((a) => a.handle)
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
