import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { nextReviewStatus } from './review-status'
import { UserError } from '@/lib/user-error'

const albumIdSchema = z.object({ albumId: z.string().min(1) })
const actionSchema = albumIdSchema.extend({
  action: z.enum(['submit', 'revision', 'approve', 'publish', 'settings']),
  feedback: z.string().trim().max(2000).optional(),
  confirmedAuthors: z.boolean().optional(),
  listed: z.boolean().optional(),
  countsTowardSemesterTotal: z.boolean().optional(),
  revisionDeadline: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
})

export const getReviewStateFn = createServerFn({ method: 'GET' })
  .validator(albumIdSchema)
  .handler(async ({ data }) => {
    const { userContext } = await import('@/lib/auth/context')
    const { loadPermissions } = await import('@/lib/roles/server')
    const { album, albumMember } = await import('@/db/schema')
    const { and, eq, isNull } = await import('drizzle-orm')
    const { session, database } = await userContext()
    const row = await database
      .select()
      .from(album)
      .where(and(eq(album.id, data.albumId), isNull(album.deletedAt)))
      .get()
    if (!row) throw new UserError('Album not found')
    const permissions = await loadPermissions(database, session.user.id)
    const author = await database
      .select()
      .from(albumMember)
      .where(
        and(
          eq(albumMember.albumId, row.id),
          eq(albumMember.userId, session.user.id)
        )
      )
      .get()
    if (
      row.ownerUserId !== session.user.id &&
      !author &&
      !permissions.includes('canReviewAlbums') &&
      !permissions.includes('canApprovePublication')
    )
      throw new UserError('Insufficient permissions')
    return {
      reviewStatus: row.reviewStatus,
      feedback: row.reviewFeedback,
      listed: row.listed,
      countsTowardSemesterTotal: row.countsTowardSemesterTotal,
      posted: row.publishedAt !== null,
    }
  })

export const transitionReviewFn = createServerFn({ method: 'POST' })
  .validator(actionSchema)
  .handler(async ({ data }) => {
    const { userContext } = await import('@/lib/auth/context')
    const { loadPermissions } = await import('@/lib/roles/server')
    const { album, albumMember, user, requestNotification } =
      await import('@/db/schema')
    const { and, eq, isNull, sql } = await import('drizzle-orm')
    const { session, database } = await userContext()
    const row = await database
      .select()
      .from(album)
      .where(and(eq(album.id, data.albumId), isNull(album.deletedAt)))
      .get()
    if (!row) throw new UserError('Album not found')
    const permissions = await loadPermissions(database, session.user.id)
    const member = await database
      .select()
      .from(user)
      .where(eq(user.id, session.user.id))
      .get()
    if (!member) throw new UserError('Unauthorized')
    const isOwner = member.isMember && row.ownerUserId === member.id
    const coAuthor = await database
      .select()
      .from(albumMember)
      .where(
        and(eq(albumMember.albumId, row.id), eq(albumMember.userId, member.id))
      )
      .get()
    const isAuthor = row.ownerUserId === member.id || !!coAuthor
    const actor = {
      isOwner,
      isAuthor,
      isAdmin: member.role === 'admin',
      canReview: permissions.includes('canReviewAlbums'),
      canPublish: permissions.includes('canApprovePublication'),
    }
    const next =
      data.action === 'settings'
        ? actor.canReview &&
          (!isAuthor || actor.isAdmin) &&
          row.reviewStatus === 'approved'
          ? 'approved'
          : null
        : nextReviewStatus(row.reviewStatus, data.action, actor, data.feedback)
    if (!next) throw new UserError('This review action is not available')
    if (data.action === 'approve' && !data.confirmedAuthors)
      throw new UserError('Confirm all co-authors before approving')
    if (data.action === 'publish' && (!row.listed || row.publishedAt))
      throw new UserError('Only listed, unposted albums can be posted')
    const now = new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1))
    const reviewDecision =
      data.action === 'approve' || data.action === 'settings'
    const update = database
      .update(album)
      .set({
        reviewStatus: next,
        updatedAt: now,
        ...(data.action === 'revision'
          ? {
              reviewFeedback: data.feedback!.trim(),
              reviewedAt: now,
              reviewedBy: member.id,
              listed: false,
            }
          : {}),
        ...(data.action === 'approve'
          ? { reviewedAt: now, reviewedBy: member.id }
          : {}),
        ...(reviewDecision
          ? {
              listed:
                data.listed ?? (data.action === 'approve' ? true : row.listed),
              countsTowardSemesterTotal:
                data.countsTowardSemesterTotal ?? row.countsTowardSemesterTotal,
            }
          : {}),
        ...(data.action === 'publish' ? { publishedAt: now } : {}),
      })
      .where(
        and(
          eq(album.id, row.id),
          eq(album.reviewStatus, row.reviewStatus),
          eq(album.updatedAt, row.updatedAt),
          isNull(album.deletedAt),
          ...(data.action === 'publish'
            ? [eq(album.listed, true), isNull(album.publishedAt)]
            : [])
        )
      )
      .returning({ id: album.id })
    const actionId = `album-review:${row.id}:${crypto.randomUUID()}`
    const marker = actionId + ':audit'
    const audit = database
      .insert(requestNotification)
      .select(
        sql`
      SELECT ${marker}, ${row.requestId}, 'audit', NULL,
        ${`Album ${row.title}: ${data.action} by ${member.name}.`}, NULL,
        'album-review', NULL, NULL, ${now.getTime()}, 'pending', NULL, NULL
      WHERE changes() > 0
    `
      )
      .onConflictDoNothing()
    const applied = sql`exists (select 1 from request_notification where id = ${marker})`
    const notifyAuthors = database
      .insert(requestNotification)
      .select(
        sql`
      SELECT ${actionId + ':author:'} || u.id, ${row.requestId}, 'member', u.telegram_chat_id,
        ${data.action === 'revision' ? `Album ${row.title}: revision required.\n${data.feedback}` : `Album ${row.title}: approved.`},
        NULL, 'album-review', NULL, NULL, ${now.getTime()}, 'pending', NULL, NULL
      FROM user u WHERE ${applied} AND ${data.action === 'revision' || data.action === 'approve' ? 1 : 0} = 1
        AND u.telegram_chat_id IS NOT NULL AND u.telegram_chat_id <> ''
        AND (u.id = ${row.ownerUserId} OR EXISTS (
          SELECT 1 FROM album_member am WHERE am.album_id = ${row.id} AND am.user_id = u.id
        ))
    `
      )
      .onConflictDoNothing()
    if (
      data.action === 'approve' ||
      (data.action === 'settings' && data.confirmedAuthors)
    ) {
      // Only confirm members when the same compare-and-set succeeded; D1 batch is atomic.
      const result = await database.batch([
        update,
        audit,
        database
          .update(albumMember)
          .set({ coAuthorApproved: true })
          .where(and(eq(albumMember.albumId, row.id), applied)),
        notifyAuthors,
      ])
      if (!result[0].length)
        throw new UserError('Album changed; refresh and try again')
    } else if (data.action === 'revision' && row.requestId) {
      const { requestAssignment } = await import('@/db/schema')
      const { clubMidnight } = await import('@/lib/semesters')
      const { clubClockParts } = await import('@/lib/requests/reminders')
      let deadline: Date
      try {
        const today = clubClockParts(now).dateIso
        if (data.revisionDeadline) {
          if (data.revisionDeadline <= today)
            throw new RangeError('Revision deadline must be a future date')
          deadline = clubMidnight(data.revisionDeadline)
        } else {
          const fallback = new Date(today + 'T00:00:00Z')
          fallback.setUTCDate(fallback.getUTCDate() + 3)
          deadline = clubMidnight(fallback.toISOString().slice(0, 10))
        }
      } catch {
        throw new UserError('Choose a valid future revision deadline')
      }
      const original = sql`coalesce(${requestAssignment.deadline}, (select default_deadline from photo_request where id = ${row.requestId}))`
      const result = await database.batch([
        update,
        audit,
        database
          .update(requestAssignment)
          .set({
            deadline: data.revisionDeadline
              ? deadline
              : sql`case when ${original} >= ${now.getTime()} then ${original} else ${deadline.getTime()} end`,
            reminder3dSentAt: null,
            reminderDueDaySentAt: null,
            reminderOverdueSentAt: null,
            overdueInternalNotifiedAt: null,
            reminderGeneration: sql`${requestAssignment.reminderGeneration} + 1`,
          })
          .where(
            and(
              eq(requestAssignment.requestId, row.requestId),
              eq(requestAssignment.status, 'assigned'),
              sql`exists (select 1 from photo_request where id = ${row.requestId}
              and completed_at is null and rejected_at is null and cancelled_at is null)`,
              sql`(${requestAssignment.photographerUserId} = ${row.ownerUserId} or exists (
            select 1 from album_member where album_id = ${row.id} and user_id = ${requestAssignment.photographerUserId}
          ))`,
              applied
            )
          ),
        notifyAuthors,
      ])
      if (!result[0].length)
        throw new UserError('Album changed; refresh and try again')
    } else {
      const result = await database.batch([update, audit, notifyAuthors])
      if (!result[0].length)
        throw new UserError('Album changed; refresh and try again')
    }
    const { invalidatePublicAlbumList } = await import('./server')
    await invalidatePublicAlbumList()
    try {
      const { env } = await import('cloudflare:workers')
      const { flushRequestNotifications } =
        await import('@/lib/requests/notifications')
      await flushRequestNotifications(database, env, { limit: 6 })
    } catch {
      console.warn('Album review delivery remains queued')
    }
    return { reviewStatus: next }
  })

export const getReviewQueueFn = createServerFn({ method: 'GET' })
  .validator(z.object({ queue: z.enum(['review', 'publication', 'approved']) }))
  .handler(async ({ data }) => {
    const { adminContext } = await import('@/lib/admin/server')
    const { album, albumMember, user } = await import('@/db/schema')
    const { and, asc, eq, inArray, isNull } = await import('drizzle-orm')
    const { database, admin } = await adminContext([
      data.queue === 'publication'
        ? 'canApprovePublication'
        : 'canReviewAlbums',
    ])
    const albums = await database
      .select({
        id: album.id,
        title: album.title,
        description: album.description,
        event: album.event,
        eventDate: album.eventDate,
        ownerId: user.id,
        ownerName: user.name,
        ownerTelegram: user.telegramUsername,
        listed: album.listed,
        countsTowardSemesterTotal: album.countsTowardSemesterTotal,
        requestId: album.requestId,
      })
      .from(album)
      .innerJoin(user, eq(user.id, album.ownerUserId))
      .where(
        and(
          eq(
            album.reviewStatus,
            data.queue === 'review' ? 'awaiting_review' : 'approved'
          ),
          isNull(album.deletedAt),
          ...(data.queue === 'publication'
            ? [eq(album.listed, true), isNull(album.publishedAt)]
            : [])
        )
      )
      .orderBy(asc(album.updatedAt))
      .limit(100)
      .all()
    if (!albums.length) return []
    const members = await database
      .select({
        albumId: albumMember.albumId,
        id: user.id,
        name: user.name,
        telegramUsername: user.telegramUsername,
      })
      .from(albumMember)
      .innerJoin(user, eq(user.id, albumMember.userId))
      .where(
        inArray(
          albumMember.albumId,
          albums.map((row) => row.id)
        )
      )
      .all()
    return albums.map((row) => {
      const authors = [
        {
          id: row.ownerId,
          name: row.ownerName,
          telegramUsername: row.ownerTelegram,
        },
        ...members.filter(
          (member) => member.albumId === row.id && member.id !== row.ownerId
        ),
      ]
      return {
        ...row,
        authors,
        canDecide:
          admin.role === 'admin' ||
          !authors.some((author) => author.id === admin.id),
      }
    })
  })
