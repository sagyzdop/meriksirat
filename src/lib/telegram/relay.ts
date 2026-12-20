import { and, eq } from 'drizzle-orm'
import { db } from '@/db'
import { photoRequest, user } from '@/db/schema'
import { loadPermissions } from '@/lib/roles/server'
import { readState, writeState } from '@/lib/app-state'
import {
  formatTelegramHandle,
  formatTelegramUserName,
} from '@/lib/requests/format'
import {
  MAX_TELEGRAM_FILE_BYTES,
  TelegramAPI,
  type UploadMediaMethod,
} from './api'
import { escapeHtml, MAX_CAPTION_LENGTH, visibleLength } from './log-format'
import type { Message } from './types'

export const MSG_ROUTE_TTL_SECONDS = 90 * 24 * 60 * 60

export interface MemberRouteRecord {
  customerChatId: string
  customerName: string
  customerUsername?: string
  requestId?: number
  customerMessageId?: number
}

export interface CustomerRouteRecord {
  groupChatId: string
  groupMessageId: number
  requestId?: number
}

export interface RelayMediaDescriptor {
  method: UploadMediaMethod
  fieldName: string
  fileId: string
  defaultFilename: string
  mimeType?: string
  supportsCaption: boolean
  fileSize?: number
}

export type RelayContentResult =
  | { ok: true; sentMessageIds: number[] }
  | { ok: false; reason: 'too_large' | 'unsupported' | 'unconfigured' }

export function memberRouteKey(
  groupChatId: number | string,
  groupMessageId: number | string
): string {
  return `msg-route:member:${groupChatId}:${groupMessageId}`
}

export function customerRouteKey(
  customerChatId: number | string,
  customerMessageId: number | string
): string {
  return `msg-route:customer:${customerChatId}:${customerMessageId}`
}

export async function saveMemberRoute(
  groupChatId: number | string,
  groupMessageId: number | string,
  record: MemberRouteRecord
): Promise<void> {
  await writeState(
    memberRouteKey(groupChatId, groupMessageId),
    JSON.stringify(record),
    MSG_ROUTE_TTL_SECONDS
  )
}

export async function readMemberRoute(
  groupChatId: number | string,
  groupMessageId: number | string
): Promise<MemberRouteRecord | null> {
  const raw = await readState(memberRouteKey(groupChatId, groupMessageId))
  if (!raw) return null
  try {
    return JSON.parse(raw) as MemberRouteRecord
  } catch {
    return null
  }
}

export async function saveCustomerRoute(
  customerChatId: number | string,
  customerMessageId: number | string,
  record: CustomerRouteRecord
): Promise<void> {
  await writeState(
    customerRouteKey(customerChatId, customerMessageId),
    JSON.stringify(record),
    MSG_ROUTE_TTL_SECONDS
  )
}

export async function readCustomerRoute(
  customerChatId: number | string,
  customerMessageId: number | string
): Promise<CustomerRouteRecord | null> {
  const raw = await readState(
    customerRouteKey(customerChatId, customerMessageId)
  )
  if (!raw) return null
  try {
    return JSON.parse(raw) as CustomerRouteRecord
  } catch {
    return null
  }
}

export function extractRelayMedia(
  message: Message
): RelayMediaDescriptor | null {
  if (message.photo && message.photo.length > 0) {
    const largest = message.photo[message.photo.length - 1]
    return {
      method: 'sendPhoto',
      fieldName: 'photo',
      fileId: largest.file_id,
      defaultFilename: 'photo.jpg',
      mimeType: 'image/jpeg',
      supportsCaption: true,
      fileSize: largest.file_size,
    }
  }
  if (message.document) {
    return {
      method: 'sendDocument',
      fieldName: 'document',
      fileId: message.document.file_id,
      defaultFilename: message.document.file_name || 'file',
      mimeType: message.document.mime_type,
      supportsCaption: true,
      fileSize: message.document.file_size,
    }
  }
  if (message.video) {
    return {
      method: 'sendVideo',
      fieldName: 'video',
      fileId: message.video.file_id,
      defaultFilename: message.video.file_name || 'video.mp4',
      mimeType: message.video.mime_type || 'video/mp4',
      supportsCaption: true,
      fileSize: message.video.file_size,
    }
  }
  if (message.animation) {
    return {
      method: 'sendAnimation',
      fieldName: 'animation',
      fileId: message.animation.file_id,
      defaultFilename: message.animation.file_name || 'animation.mp4',
      mimeType: message.animation.mime_type || 'video/mp4',
      supportsCaption: true,
      fileSize: message.animation.file_size,
    }
  }
  if (message.audio) {
    return {
      method: 'sendAudio',
      fieldName: 'audio',
      fileId: message.audio.file_id,
      defaultFilename: message.audio.file_name || 'audio.mp3',
      mimeType: message.audio.mime_type || 'audio/mpeg',
      supportsCaption: true,
      fileSize: message.audio.file_size,
    }
  }
  if (message.voice) {
    return {
      method: 'sendVoice',
      fieldName: 'voice',
      fileId: message.voice.file_id,
      defaultFilename: 'voice.ogg',
      mimeType: message.voice.mime_type || 'audio/ogg',
      supportsCaption: true,
      fileSize: message.voice.file_size,
    }
  }
  if (message.video_note) {
    return {
      method: 'sendVideoNote',
      fieldName: 'video_note',
      fileId: message.video_note.file_id,
      defaultFilename: 'video_note.mp4',
      mimeType: 'video/mp4',
      supportsCaption: false,
      fileSize: message.video_note.file_size,
    }
  }
  if (message.sticker) {
    return {
      method: 'sendSticker',
      fieldName: 'sticker',
      fileId: message.sticker.file_id,
      defaultFilename: 'sticker.webp',
      mimeType: 'image/webp',
      supportsCaption: false,
      fileSize: message.sticker.file_size,
    }
  }
  return null
}

function filenameFromPath(
  filePath: string | undefined,
  fallback: string
): string {
  if (!filePath) return fallback
  const segment = filePath.split('/').pop()?.trim()
  return segment || fallback
}

export async function relayMessageContent(params: {
  sourceApi: TelegramAPI
  targetApi: TelegramAPI
  targetChatId: number | string
  message: Message
  headerHtml: string
  replyToMessageId?: number
}): Promise<RelayContentResult> {
  const {
    sourceApi,
    targetApi,
    targetChatId,
    message,
    headerHtml,
    replyToMessageId,
  } = params

  const replyParams = replyToMessageId
    ? { message_id: replyToMessageId, allow_sending_without_reply: true }
    : undefined

  const media = extractRelayMedia(message)
  if (media) {
    if (media.fileSize && media.fileSize > MAX_TELEGRAM_FILE_BYTES) {
      return { ok: false, reason: 'too_large' }
    }

    const fileMeta = await sourceApi.getFile(media.fileId)
    if (fileMeta.file_size && fileMeta.file_size > MAX_TELEGRAM_FILE_BYTES) {
      return { ok: false, reason: 'too_large' }
    }
    if (!fileMeta.file_path) {
      return { ok: false, reason: 'unsupported' }
    }

    const buffer = await sourceApi.downloadFile(fileMeta.file_path)
    const blob = new Blob([buffer], {
      type: media.mimeType || 'application/octet-stream',
    })
    const filename =
      media.defaultFilename !== 'file'
        ? media.defaultFilename
        : filenameFromPath(fileMeta.file_path, media.defaultFilename)

    const bodyHtml = message.caption
      ? `${headerHtml}\n\n${escapeHtml(message.caption)}`
      : headerHtml

    if (
      media.supportsCaption &&
      visibleLength(bodyHtml) <= MAX_CAPTION_LENGTH
    ) {
      const sent = await targetApi.sendMediaUpload(
        media.method,
        targetChatId,
        media.fieldName,
        blob,
        filename,
        {
          caption: bodyHtml,
          parse_mode: 'HTML',
          reply_parameters: replyParams,
        }
      )
      return { ok: true, sentMessageIds: [sent.message_id] }
    }

    const headerMsg = await targetApi.sendMessage(targetChatId, bodyHtml, {
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_parameters: replyParams,
    })
    const mediaMsg = await targetApi.sendMediaUpload(
      media.method,
      targetChatId,
      media.fieldName,
      blob,
      filename,
      {
        reply_parameters: {
          message_id: headerMsg.message_id,
          allow_sending_without_reply: true,
        },
      }
    )
    return {
      ok: true,
      sentMessageIds: [headerMsg.message_id, mediaMsg.message_id],
    }
  }

  if (message.text) {
    const sent = await targetApi.sendMessage(
      targetChatId,
      `${headerHtml}\n\n${escapeHtml(message.text)}`,
      {
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_parameters: replyParams,
      }
    )
    return { ok: true, sentMessageIds: [sent.message_id] }
  }

  return { ok: false, reason: 'unsupported' }
}

export interface RelayEnv {
  meriksirat_d1: D1Database
  TELEGRAM_MEMBER_BOT_TOKEN?: string
  TELEGRAM_CUSTOMER_BOT_TOKEN?: string
  TELEGRAM_APPLICATIONS_CHAT_ID?: string
}

export async function relayCustomerMessageToGroup(params: {
  env: RelayEnv
  message: Message
  requestId?: number
  replyToGroupMessageId?: number
}): Promise<RelayContentResult> {
  const { env, message, requestId, replyToGroupMessageId } = params

  if (
    !env.TELEGRAM_CUSTOMER_BOT_TOKEN ||
    !env.TELEGRAM_MEMBER_BOT_TOKEN ||
    !env.TELEGRAM_APPLICATIONS_CHAT_ID
  ) {
    return { ok: false, reason: 'unconfigured' }
  }

  const customerChatId = String(message.chat.id)
  const progressKey = `relay-progress:customer:${customerChatId}:${message.message_id}`
  const prior = await readState(progressKey)
  if (prior) {
    try {
      return JSON.parse(prior) as RelayContentResult
    } catch {
      /* retry invalid legacy state */
    }
  }
  const customerName = formatTelegramUserName(message.from)
  const customerUsername = message.from?.username

  const handleHtml = formatTelegramHandle(customerName, customerUsername)
  const headerHtml = requestId
    ? `💬 <b>Message from <i>${handleHtml}</i></b> — Request #${requestId}`
    : `💬 <b>Message from <i>${handleHtml}</i></b>`

  const customerApi = new TelegramAPI(env.TELEGRAM_CUSTOMER_BOT_TOKEN)
  const memberApi = new TelegramAPI(env.TELEGRAM_MEMBER_BOT_TOKEN)

  const result = await relayMessageContent({
    sourceApi: customerApi,
    targetApi: memberApi,
    targetChatId: env.TELEGRAM_APPLICATIONS_CHAT_ID,
    message,
    headerHtml,
    replyToMessageId: replyToGroupMessageId,
  })

  if (result.ok) {
    const record: MemberRouteRecord = {
      customerChatId,
      customerName,
      customerUsername,
      requestId,
      customerMessageId: message.message_id,
    }
    for (const sentId of result.sentMessageIds) {
      await saveMemberRoute(env.TELEGRAM_APPLICATIONS_CHAT_ID, sentId, record)
    }
    await writeState(progressKey, JSON.stringify(result), MSG_ROUTE_TTL_SECONDS)
  }

  return result
}

async function lookupRouteFromRequestCard(
  d1: D1Database,
  groupChatId: string,
  groupMessageId: string
): Promise<MemberRouteRecord | null> {
  const row = await db(d1)
    .select({
      id: photoRequest.id,
      customerTelegramChatId: photoRequest.customerTelegramChatId,
      customerName: photoRequest.customerName,
      customerTelegramUsername: photoRequest.customerTelegramUsername,
    })
    .from(photoRequest)
    .where(
      and(
        eq(photoRequest.groupChatId, groupChatId),
        eq(photoRequest.groupMessageId, groupMessageId)
      )
    )
    .limit(1)
    .then((rows) => rows[0])

  if (!row) return null
  return {
    customerChatId: row.customerTelegramChatId,
    customerName: row.customerName,
    customerUsername: row.customerTelegramUsername ?? undefined,
    requestId: row.id,
  }
}

export async function handleApplicationsGroupReply(params: {
  env: RelayEnv
  message: Message
  memberApi: TelegramAPI
}): Promise<boolean> {
  const { env, message, memberApi } = params
  if (
    !message.reply_to_message ||
    !message.from ||
    message.from.is_bot ||
    String(message.chat.id) !== String(env.TELEGRAM_APPLICATIONS_CHAT_ID)
  )
    return false
  const database = db(env.meriksirat_d1)
  const members = await database
    .select({
      id: user.id,
      status: user.status,
      bannedAt: user.bannedAt,
      isMember: user.isMember,
    })
    .from(user)
    .where(eq(user.telegramChatId, String(message.from.id)))
    .limit(2)
    .all()
  const member = members[0]
  if (
    members.length !== 1 ||
    !member.isMember ||
    member.status !== 'Active' ||
    member.bannedAt ||
    !(await loadPermissions(database, member.id)).includes('canManageRequests')
  )
    return false

  const groupChatId = String(message.chat.id)
  const replyToId = message.reply_to_message.message_id

  const route =
    (await readMemberRoute(groupChatId, replyToId)) ??
    (await lookupRouteFromRequestCard(
      env.meriksirat_d1,
      groupChatId,
      String(replyToId)
    ))

  if (!route || !/^\d+$/.test(route.customerChatId)) return false

  if (!env.TELEGRAM_CUSTOMER_BOT_TOKEN) {
    console.error(
      'TELEGRAM_CUSTOMER_BOT_TOKEN is not configured; cannot relay reply to customer'
    )
    return true
  }

  const customerApi = new TelegramAPI(env.TELEGRAM_CUSTOMER_BOT_TOKEN)
  const headerHtml = route.requestId
    ? `💬 <b>Message from <i>NU Image</i></b> — Request #${route.requestId}`
    : '💬 <b>Message from <i>NU Image</i></b>'

  const result = await relayMessageContent({
    sourceApi: memberApi,
    targetApi: customerApi,
    targetChatId: route.customerChatId,
    message,
    headerHtml,
    replyToMessageId: route.customerMessageId,
  })

  if (!result.ok) {
    const reasonText =
      result.reason === 'too_large'
        ? 'Could not deliver to the client: file exceeds Telegram’s 20 MB bot limit.'
        : 'Could not deliver that message type to the client.'
    await memberApi
      .sendMessage(groupChatId, reasonText, {
        reply_parameters: {
          message_id: message.message_id,
          allow_sending_without_reply: true,
        },
      })
      .catch(() => {})
    return true
  }

  for (const sentId of result.sentMessageIds) {
    await saveCustomerRoute(route.customerChatId, sentId, {
      groupChatId,
      groupMessageId: message.message_id,
      requestId: route.requestId,
    })
  }

  await memberApi
    .setMessageReaction(groupChatId, message.message_id, '✅')
    .catch(() => {})

  return true
}
