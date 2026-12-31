import { and, eq, isNotNull, isNull, or } from 'drizzle-orm'
import { db } from '@/db'
import { photoRequest, requestPhotographer, user } from '@/db/schema'
import { escapeHtml } from '@/lib/telegram/log-format'
import { logRequestActivity } from '@/lib/telegram/logging'
import { UserError } from '@/lib/user-error'
import { formatUserDisplayName } from '@/lib/utils'
import {
  notifyCustomerMessage,
  notifyMemberMessage,
  syncRequestGroupCard,
  type RequestNotificationEnv,
} from './card-sync'
import {
  formatCustomerCompletedMessage,
  formatCustomerRejectedMessage,
  formatCustomerReopenedMessage,
} from './format'

export interface ManageRequestActor {
  id: string
  name: string
  firstName: string | null
  lastName: string | null
  telegramUsername: string | null
}

function formatActorLabel(actor: ManageRequestActor): string {
  const display = formatUserDisplayName(actor)
  const clean = actor.telegramUsername?.replace(/^@/, '').trim()
  return clean ? `${display} (@${clean})` : display
}

export async function completePhotoRequest(
  env: RequestNotificationEnv,
  input: {
    requestId: number
    actor: ManageRequestActor
    countsTowardSemesterTotal?: boolean
  }
): Promise<{ requestId: number; message: string }> {
  const database = db(env.meriksirat_d1)
  const now = new Date()
  const counts = Boolean(input.countsTowardSemesterTotal)

  const updated = await database
    .update(photoRequest)
    .set({
      completedAt: now,
      completedBy: input.actor.id,
      countsTowardSemesterTotal: counts,
      updatedAt: now,
    })
    .where(
      and(
        eq(photoRequest.id, input.requestId),
        isNull(photoRequest.cancelledAt),
        isNull(photoRequest.completedAt),
        isNull(photoRequest.rejectedAt)
      )
    )
    .returning()
    .get()

  if (!updated) {
    const existing = await database
      .select({
        id: photoRequest.id,
        cancelledAt: photoRequest.cancelledAt,
        completedAt: photoRequest.completedAt,
        rejectedAt: photoRequest.rejectedAt,
      })
      .from(photoRequest)
      .where(eq(photoRequest.id, input.requestId))
      .get()

    if (!existing) throw new UserError('Request not found.')
    if (existing.completedAt) {
      throw new UserError('This request is already completed.')
    }
    if (existing.cancelledAt) {
      throw new UserError('Cancelled requests cannot be completed.')
    }
    if (existing.rejectedAt) {
      throw new UserError('Reopen this rejected request before completing it.')
    }
    throw new UserError('This request could not be completed.')
  }

  await database
    .update(requestPhotographer)
    .set({
      replacementToUserId: null,
      replacementRequestedAt: null,
    })
    .where(
      and(
        eq(requestPhotographer.requestId, input.requestId),
        isNotNull(requestPhotographer.replacementToUserId)
      )
    )

  await syncRequestGroupCard(env, input.requestId)
  await notifyCustomerMessage(
    env,
    updated.customerTelegramChatId,
    formatCustomerCompletedMessage(updated)
  )
  await logRequestActivity({
    requestId: updated.id,
    eventName: updated.eventName,
    organization: updated.organization,
    action: 'completed',
    actorName: formatActorLabel(input.actor),
    details: counts
      ? ['Counts toward semester total (off-platform delivery)']
      : undefined,
  })

  return {
    requestId: updated.id,
    message: `Request #${updated.id} marked as completed.`,
  }
}

export async function rejectPhotoRequest(
  env: RequestNotificationEnv,
  input: {
    requestId: number
    actor: ManageRequestActor
    reason: string
  }
): Promise<{ requestId: number; message: string }> {
  const reason = input.reason.trim()
  if (!reason || reason.length > 1000) {
    throw new UserError('Enter a rejection reason of up to 1000 characters.')
  }

  const database = db(env.meriksirat_d1)
  const now = new Date()

  const updated = await database
    .update(photoRequest)
    .set({
      rejectedAt: now,
      rejectedBy: input.actor.id,
      rejectionReason: reason,
      updatedAt: now,
    })
    .where(
      and(
        eq(photoRequest.id, input.requestId),
        isNull(photoRequest.cancelledAt),
        isNull(photoRequest.completedAt),
        isNull(photoRequest.rejectedAt)
      )
    )
    .returning()
    .get()

  if (!updated) {
    const existing = await database
      .select({
        id: photoRequest.id,
        cancelledAt: photoRequest.cancelledAt,
        completedAt: photoRequest.completedAt,
        rejectedAt: photoRequest.rejectedAt,
      })
      .from(photoRequest)
      .where(eq(photoRequest.id, input.requestId))
      .get()

    if (!existing) throw new UserError('Request not found.')
    if (existing.rejectedAt) {
      throw new UserError('This request is already rejected.')
    }
    if (existing.cancelledAt) {
      throw new UserError('Cancelled requests cannot be rejected.')
    }
    if (existing.completedAt) {
      throw new UserError('Reopen this completed request before rejecting it.')
    }
    throw new UserError('This request could not be rejected.')
  }

  const activePhotographers = await database
    .select({
      telegramChatId: user.telegramChatId,
    })
    .from(requestPhotographer)
    .innerJoin(user, eq(requestPhotographer.photographerUserId, user.id))
    .where(
      and(
        eq(requestPhotographer.requestId, input.requestId),
        eq(requestPhotographer.status, 'assigned')
      )
    )

  await database
    .update(requestPhotographer)
    .set({
      status: 'cancelled',
      replacementToUserId: null,
      replacementRequestedAt: null,
    })
    .where(
      and(
        eq(requestPhotographer.requestId, input.requestId),
        eq(requestPhotographer.status, 'assigned')
      )
    )

  for (const photographer of activePhotographers) {
    await notifyMemberMessage(
      env,
      photographer.telegramChatId,
      [
        `⛔ <b>Request #${updated.id} was rejected</b>`,
        '',
        escapeHtml(updated.eventName),
        `Reason: ${escapeHtml(reason)}`,
        '',
        'Your photographer slot has been released.',
      ].join('\n')
    )
  }

  await syncRequestGroupCard(env, input.requestId)
  await notifyCustomerMessage(
    env,
    updated.customerTelegramChatId,
    formatCustomerRejectedMessage(updated, reason)
  )
  await logRequestActivity({
    requestId: updated.id,
    eventName: updated.eventName,
    organization: updated.organization,
    action: 'rejected',
    actorName: formatActorLabel(input.actor),
    reason,
  })

  return {
    requestId: updated.id,
    message: `Request #${updated.id} rejected.`,
  }
}

export async function reopenPhotoRequest(
  env: RequestNotificationEnv,
  input: {
    requestId: number
    actor: ManageRequestActor
  }
): Promise<{ requestId: number; message: string }> {
  const database = db(env.meriksirat_d1)
  const now = new Date()

  const updated = await database
    .update(photoRequest)
    .set({
      completedAt: null,
      completedBy: null,
      countsTowardSemesterTotal: false,
      rejectedAt: null,
      rejectedBy: null,
      rejectionReason: null,
      updatedAt: now,
    })
    .where(
      and(
        eq(photoRequest.id, input.requestId),
        isNull(photoRequest.cancelledAt),
        or(
          isNotNull(photoRequest.completedAt),
          isNotNull(photoRequest.rejectedAt)
        )
      )
    )
    .returning()
    .get()

  if (!updated) {
    const existing = await database
      .select({
        id: photoRequest.id,
        cancelledAt: photoRequest.cancelledAt,
        completedAt: photoRequest.completedAt,
        rejectedAt: photoRequest.rejectedAt,
      })
      .from(photoRequest)
      .where(eq(photoRequest.id, input.requestId))
      .get()

    if (!existing) throw new UserError('Request not found.')
    if (existing.cancelledAt) {
      throw new UserError('Customer-cancelled requests cannot be reopened.')
    }
    throw new UserError('This request is already open.')
  }

  await syncRequestGroupCard(env, input.requestId)
  await notifyCustomerMessage(
    env,
    updated.customerTelegramChatId,
    formatCustomerReopenedMessage(updated)
  )
  await logRequestActivity({
    requestId: updated.id,
    eventName: updated.eventName,
    organization: updated.organization,
    action: 'reopened',
    actorName: formatActorLabel(input.actor),
  })

  return {
    requestId: updated.id,
    message: `Request #${updated.id} reopened.`,
  }
}
