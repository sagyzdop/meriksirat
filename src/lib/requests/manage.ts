import { and, eq, isNotNull, isNull, or, sql } from 'drizzle-orm'
import { db } from '@/db'
import { album, photoRequest, user } from '@/db/schema'
import { loadPermissions } from '@/lib/roles/server'
import { UserError } from '@/lib/user-error'
import type { RequestNotificationEnv } from './card-sync'
import { flushRequestNotifications } from './notifications'

export type ManageRequestInput = {
  requestId: number
  action: 'complete' | 'reject' | 'reopen'
  actorId: string
  reason?: string
  confirmIncompleteAlbums?: boolean
  expectedUpdatedAt?: string
}

export async function managePhotoRequest(
  env: RequestNotificationEnv,
  input: ManageRequestInput
) {
  const database = db(env.meriksirat_d1)
  const permissions = await loadPermissions(database, input.actorId)
  if (!permissions.includes('canManageRequests')) {
    throw new UserError(
      'You do not have permission to manage photography requests.'
    )
  }
  const actor = await database
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, input.actorId))
    .get()
  if (!actor) throw new UserError('Member account not found.')
  const reason = input.reason?.trim() || ''
  if (input.action === 'reject' && (!reason || reason.length > 2000)) {
    throw new UserError('Enter a rejection reason of up to 2000 characters.')
  }
  if (input.action === 'complete' && !input.confirmIncompleteAlbums) {
    const linked = await database
      .select({ reviewStatus: album.reviewStatus })
      .from(album)
      .where(and(eq(album.requestId, input.requestId), isNull(album.deletedAt)))
      .all()
    if (!linked.length || linked.some((a) => a.reviewStatus !== 'approved')) {
      throw new UserError(
        'Confirm completion with missing or unapproved albums.'
      )
    }
  }
  const now = new Date()
  const updates =
    input.action === 'complete'
      ? { completedAt: now, completedBy: actor.id }
      : input.action === 'reject'
        ? { rejectedAt: now, rejectedBy: actor.id, rejectionReason: reason }
        : {
            completedAt: null,
            completedBy: null,
            rejectedAt: null,
            rejectedBy: null,
            rejectionReason: null,
          }
  const changed = await database
    .update(photoRequest)
    .set({
      ...updates,
      workflowVersion: sql`${photoRequest.workflowVersion} + 1`,
      lastActorId: actor.id,
      updatedAt: now,
    })
    .where(
      and(
        eq(photoRequest.id, input.requestId),
        input.expectedUpdatedAt
          ? eq(photoRequest.updatedAt, new Date(input.expectedUpdatedAt))
          : undefined,
        input.action === 'complete' && !input.confirmIncompleteAlbums
          ? sql`
        exists(select 1 from album a where a.request_id = ${input.requestId} and a.deleted_at is null)
        and not exists(select 1 from album a where a.request_id = ${input.requestId} and a.deleted_at is null and a.review_status <> 'approved')
      `
          : undefined,
        isNull(photoRequest.cancelledAt),
        input.action === 'reopen'
          ? or(
              isNotNull(photoRequest.completedAt),
              isNotNull(photoRequest.rejectedAt)
            )
          : and(
              isNull(photoRequest.completedAt),
              isNull(photoRequest.rejectedAt)
            )
      )
    )
    .returning({ id: photoRequest.id })
    .get()
  if (!changed)
    throw new UserError('Request state changed or the action is not permitted.')
  await flushRequestNotifications(database, env)
  return {
    message:
      input.action === 'complete'
        ? 'Request completed.'
        : input.action === 'reject'
          ? 'Request rejected.'
          : 'Request reopened.',
  }
}
