import { createServerFn } from '@tanstack/react-start'
import { UserError } from '@/lib/user-error'
import {
  AlbumIdSchema,
  ApproveAlbumSchema,
  PublishAlbumSchema,
  RequestAlbumRevisionSchema,
  type AlbumAuthor,
  type LinkableRequestOption,
  type ReviewQueueItem,
  type ReviewQueueResponse,
} from './types'

async function notifyAlbumAuthors(input: {
  database: ReturnType<(typeof import('@/db'))['db']>
  albumId: string
  ownerUserId: string
  excludeUserId?: string
  htmlText: string
  botToken?: string
}) {
  if (!input.botToken) return
  const [{ eq, inArray }, { albumMember, user }, { TelegramAPI }] =
    await Promise.all([
      import('drizzle-orm'),
      import('@/db/schema'),
      import('@/lib/telegram/api'),
    ])

  const members = await input.database
    .select({ userId: albumMember.userId })
    .from(albumMember)
    .where(eq(albumMember.albumId, input.albumId))
    .all()

  const targetIds = [
    ...new Set([input.ownerUserId, ...members.map((m) => m.userId)]),
  ].filter((id) => id !== input.excludeUserId)

  if (targetIds.length === 0) return

  const recipients = await input.database
    .select({
      id: user.id,
      telegramChatId: user.telegramChatId,
      status: user.status,
      bannedAt: user.bannedAt,
    })
    .from(user)
    .where(inArray(user.id, targetIds))
    .all()

  const api = new TelegramAPI(input.botToken)
  for (const r of recipients) {
    if (!r.telegramChatId || r.bannedAt || r.status !== 'Active') continue
    await api
      .sendMessage(r.telegramChatId, input.htmlText, {
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      })
      .catch((error) => {
        console.warn('Failed to notify album author:', {
          albumId: input.albumId,
          userId: r.id,
          error: error instanceof Error ? error.message : String(error),
        })
      })
  }
}

async function notifyPermissionHolders(input: {
  database: ReturnType<(typeof import('@/db'))['db']>
  permission: 'canReviewAlbums' | 'canApprovePublication'
  excludeUserIds?: readonly string[]
  htmlText: string
  botToken?: string
}) {
  if (!input.botToken) return
  const [{ findUsersWithPermission }, { TelegramAPI }] = await Promise.all([
    import('@/lib/roles/server'),
    import('@/lib/telegram/api'),
  ])
  const excluded = new Set(input.excludeUserIds ?? [])
  const users = await findUsersWithPermission(input.database, input.permission)
  const api = new TelegramAPI(input.botToken)
  for (const recipient of users) {
    if (!recipient.telegramChatId || excluded.has(recipient.id)) continue
    await api
      .sendMessage(recipient.telegramChatId, input.htmlText, {
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      })
      .catch((error) => {
        console.warn('Failed to notify staff:', {
          permission: input.permission,
          userId: recipient.id,
          error: error instanceof Error ? error.message : String(error),
        })
      })
  }
}

export const getLinkableRequestsFn = createServerFn({ method: 'GET' }).handler(
  async (): Promise<LinkableRequestOption[]> => {
    const [
      { getRequestHeaders },
      { env },
      { db },
      { and, desc, eq, inArray, isNull },
      schema,
      { getSessionUser },
      { hasAnyPermission },
      { derivePhotoRequestStatus },
    ] = await Promise.all([
      import('@tanstack/react-start/server'),
      import('cloudflare:workers'),
      import('@/db'),
      import('drizzle-orm'),
      import('@/db/schema'),
      import('./server'),
      import('@/lib/roles/permissions'),
      import('@/lib/requests/status'),
    ])

    const currentUser = await getSessionUser(getRequestHeaders())
    if (!currentUser) return []

    const database = db(env.meriksirat_d1 as D1Database)
    const isStaff = hasAnyPermission(currentUser, [
      'canManageAlbums',
      'canReviewAlbums',
      'canManageRequests',
    ])

    let requestRows: Array<{
      id: number
      eventName: string
      organization: string
      eventDate: Date
      photographersNeeded: number
      completedAt: Date | null
      rejectedAt: Date | null
      cancelledAt: Date | null
    }>

    if (isStaff) {
      requestRows = await database
        .select({
          id: schema.photoRequest.id,
          eventName: schema.photoRequest.eventName,
          organization: schema.photoRequest.organization,
          eventDate: schema.photoRequest.eventDate,
          photographersNeeded: schema.photoRequest.photographersNeeded,
          completedAt: schema.photoRequest.completedAt,
          rejectedAt: schema.photoRequest.rejectedAt,
          cancelledAt: schema.photoRequest.cancelledAt,
        })
        .from(schema.photoRequest)
        .where(
          and(
            isNull(schema.photoRequest.cancelledAt),
            isNull(schema.photoRequest.rejectedAt)
          )
        )
        .orderBy(
          desc(schema.photoRequest.eventDate),
          desc(schema.photoRequest.id)
        )
        .limit(100)
        .all()
    } else {
      requestRows = await database
        .select({
          id: schema.photoRequest.id,
          eventName: schema.photoRequest.eventName,
          organization: schema.photoRequest.organization,
          eventDate: schema.photoRequest.eventDate,
          photographersNeeded: schema.photoRequest.photographersNeeded,
          completedAt: schema.photoRequest.completedAt,
          rejectedAt: schema.photoRequest.rejectedAt,
          cancelledAt: schema.photoRequest.cancelledAt,
        })
        .from(schema.requestPhotographer)
        .innerJoin(
          schema.photoRequest,
          eq(schema.requestPhotographer.requestId, schema.photoRequest.id)
        )
        .where(
          and(
            eq(schema.requestPhotographer.photographerUserId, currentUser.id),
            eq(schema.requestPhotographer.status, 'assigned'),
            isNull(schema.photoRequest.cancelledAt),
            isNull(schema.photoRequest.rejectedAt)
          )
        )
        .orderBy(
          desc(schema.photoRequest.eventDate),
          desc(schema.photoRequest.id)
        )
        .all()
    }

    if (requestRows.length === 0) return []

    const ids = requestRows.map((r) => r.id)
    const slotRows = await database
      .select({ requestId: schema.requestPhotographer.requestId })
      .from(schema.requestPhotographer)
      .where(
        and(
          inArray(schema.requestPhotographer.requestId, ids),
          eq(schema.requestPhotographer.status, 'assigned')
        )
      )
      .all()

    const countByReq = new Map<number, number>()
    for (const slot of slotRows) {
      countByReq.set(slot.requestId, (countByReq.get(slot.requestId) ?? 0) + 1)
    }

    return requestRows.map((req) => ({
      id: req.id,
      eventName: req.eventName,
      organization: req.organization,
      eventDate: req.eventDate.toISOString(),
      status: derivePhotoRequestStatus({
        cancelledAt: req.cancelledAt,
        completedAt: req.completedAt,
        rejectedAt: req.rejectedAt,
        photographersNeeded: req.photographersNeeded,
        activePhotographerCount: countByReq.get(req.id) ?? 0,
      }),
    }))
  }
)

export const getReviewQueueFn = createServerFn({ method: 'GET' }).handler(
  async (): Promise<ReviewQueueResponse> => {
    const [
      { adminContext },
      { and, asc, desc, eq, inArray, isNotNull, isNull },
      schema,
      { loadSettings },
      { isRequestOpen },
      { canApproveAlbum },
      { albumCoverUrl },
    ] = await Promise.all([
      import('@/lib/admin/server'),
      import('drizzle-orm'),
      import('@/db/schema'),
      import('@/lib/booking/load-settings'),
      import('@/lib/requests/status'),
      import('./review'),
      import('./urls'),
    ])

    const { database, admin: adminUser } = await adminContext([
      'canReviewAlbums',
      'canApprovePublication',
    ])

    const selectFields = {
      id: schema.album.id,
      title: schema.album.title,
      description: schema.album.description,
      event: schema.album.event,
      eventDate: schema.album.eventDate,
      coverFileId: schema.album.coverFileId,
      photoCount: schema.album.photoCount,
      ownerUserId: schema.album.ownerUserId,
      ownerName: schema.user.name,
      ownerTelegramUsername: schema.user.telegramUsername,
      ownerTelegramChatId: schema.user.telegramChatId,
      requestId: schema.album.requestId,
      requestEventName: schema.photoRequest.eventName,
      requestDefaultDeadline: schema.photoRequest.defaultDeadline,
      requestCancelledAt: schema.photoRequest.cancelledAt,
      requestCompletedAt: schema.photoRequest.completedAt,
      requestRejectedAt: schema.photoRequest.rejectedAt,
      reviewStatus: schema.album.reviewStatus,
      reviewFeedback: schema.album.reviewFeedback,
      reviewedAt: schema.album.reviewedAt,
      listed: schema.album.listed,
      countsTowardSemesterTotal: schema.album.countsTowardSemesterTotal,
      publicationDecidedAt: schema.album.publicationDecidedAt,
      postedAt: schema.album.postedAt,
      createdAt: schema.album.createdAt,
    }

    const [awaitingRows, readyRows, publishedRows, settingsRow] =
      await Promise.all([
        database
          .select(selectFields)
          .from(schema.album)
          .innerJoin(schema.user, eq(schema.album.ownerUserId, schema.user.id))
          .leftJoin(
            schema.photoRequest,
            eq(schema.album.requestId, schema.photoRequest.id)
          )
          .where(
            and(
              isNull(schema.album.deletedAt),
              eq(schema.album.reviewStatus, 'awaiting_review')
            )
          )
          .orderBy(asc(schema.album.eventDate), asc(schema.album.createdAt))
          .all(),
        database
          .select(selectFields)
          .from(schema.album)
          .innerJoin(schema.user, eq(schema.album.ownerUserId, schema.user.id))
          .leftJoin(
            schema.photoRequest,
            eq(schema.album.requestId, schema.photoRequest.id)
          )
          .where(
            and(
              isNull(schema.album.deletedAt),
              eq(schema.album.reviewStatus, 'approved'),
              isNull(schema.album.publicationDecidedAt)
            )
          )
          .orderBy(desc(schema.album.reviewedAt), desc(schema.album.createdAt))
          .all(),
        database
          .select(selectFields)
          .from(schema.album)
          .innerJoin(schema.user, eq(schema.album.ownerUserId, schema.user.id))
          .leftJoin(
            schema.photoRequest,
            eq(schema.album.requestId, schema.photoRequest.id)
          )
          .where(
            and(
              isNull(schema.album.deletedAt),
              eq(schema.album.reviewStatus, 'approved'),
              isNotNull(schema.album.publicationDecidedAt)
            )
          )
          .orderBy(desc(schema.album.publicationDecidedAt))
          .limit(30)
          .all(),
        loadSettings(database),
      ])

    const allRows = [...awaitingRows, ...readyRows, ...publishedRows]
    const albumIds = [...new Set(allRows.map((r) => r.id))]
    const requestIds = [
      ...new Set(
        allRows
          .map((r) => r.requestId)
          .filter((id): id is number => id !== null)
      ),
    ]

    const [memberRows, slotRows] = await Promise.all([
      albumIds.length > 0
        ? database
            .select({
              albumId: schema.albumMember.albumId,
              userId: schema.user.id,
              name: schema.user.name,
              telegramUsername: schema.user.telegramUsername,
              telegramChatId: schema.user.telegramChatId,
              coAuthorApproved: schema.albumMember.coAuthorApproved,
            })
            .from(schema.albumMember)
            .innerJoin(
              schema.user,
              eq(schema.albumMember.userId, schema.user.id)
            )
            .where(inArray(schema.albumMember.albumId, albumIds))
            .all()
        : Promise.resolve([]),
      requestIds.length > 0
        ? database
            .select({
              requestId: schema.requestPhotographer.requestId,
              photographerUserId: schema.requestPhotographer.photographerUserId,
              deadline: schema.requestPhotographer.deadline,
            })
            .from(schema.requestPhotographer)
            .where(
              and(
                inArray(schema.requestPhotographer.requestId, requestIds),
                eq(schema.requestPhotographer.status, 'assigned')
              )
            )
            .all()
        : Promise.resolve([]),
    ])

    const membersByAlbum = new Map<string, AlbumAuthor[]>()
    for (const m of memberRows) {
      const list = membersByAlbum.get(m.albumId) ?? []
      list.push({
        id: m.userId,
        name: m.name,
        telegramUsername: m.telegramUsername,
        telegramChatId: m.telegramChatId,
        coAuthorApproved: m.coAuthorApproved,
      })
      membersByAlbum.set(m.albumId, list)
    }

    const toQueueItem = (row: (typeof allRows)[number]): ReviewQueueItem => {
      const coAuthors = membersByAlbum.get(row.id) ?? []
      const authors: AlbumAuthor[] = [
        {
          id: row.ownerUserId,
          name: row.ownerName,
          telegramUsername: row.ownerTelegramUsername,
          telegramChatId: row.ownerTelegramChatId,
          coAuthorApproved: true,
        },
        ...coAuthors,
      ]
      const authorIds = new Set(authors.map((a) => a.id))
      let currentDeadline: string | null = null
      if (row.requestId !== null && row.requestDefaultDeadline) {
        const matchingSlot = slotRows.find(
          (s) =>
            s.requestId === row.requestId &&
            authorIds.has(s.photographerUserId) &&
            s.deadline !== null
        )
        currentDeadline = (
          matchingSlot?.deadline ?? row.requestDefaultDeadline
        ).toISOString()
      }

      return {
        id: row.id,
        title: row.title,
        description: row.description ?? '',
        event: row.event ?? '',
        eventDate: row.eventDate.toISOString(),
        coverUrl: row.coverFileId ? albumCoverUrl(row.coverFileId) : null,
        photoCount: row.photoCount,
        ownerUserId: row.ownerUserId,
        ownerName: row.ownerName,
        authors,
        requestId: row.requestId ?? null,
        requestEventName: row.requestEventName ?? null,
        requestIsOpen:
          row.requestId !== null
            ? isRequestOpen({
                cancelledAt: row.requestCancelledAt,
                completedAt: row.requestCompletedAt,
                rejectedAt: row.requestRejectedAt,
              })
            : false,
        currentDeadline,
        reviewStatus: row.reviewStatus,
        reviewFeedback: row.reviewFeedback ?? null,
        reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
        listed: row.listed,
        countsTowardSemesterTotal: row.countsTowardSemesterTotal,
        publicationDecidedAt: row.publicationDecidedAt
          ? row.publicationDecidedAt.toISOString()
          : null,
        postedAt: row.postedAt ? row.postedAt.toISOString() : null,
        createdAt: row.createdAt.toISOString(),
        canApprove: canApproveAlbum({
          reviewerId: adminUser.id,
          reviewerRole: adminUser.role,
          ownerUserId: row.ownerUserId,
          coAuthorIds: coAuthors.map((c) => c.id),
        }),
      }
    }

    return {
      awaitingReview: awaitingRows.map(toQueueItem),
      readyToPublish: readyRows.map(toQueueItem),
      recentlyPublished: publishedRows.map(toQueueItem),
      publicChannelId: settingsRow.publicTelegramChannelId ?? null,
    }
  }
)

export const submitAlbumForReviewFn = createServerFn({ method: 'POST' })
  .validator(AlbumIdSchema)
  .handler(async ({ data }) => {
    const [
      { getRequestHeaders },
      { env },
      { db },
      { and, eq, inArray, isNull },
      schema,
      { resolveAlbumAccess, requireAccess },
      { canSubmitAlbumForReview },
      { escapeHtml },
      { logAlbumActivityByUser },
      { siteOrigin },
    ] = await Promise.all([
      import('@tanstack/react-start/server'),
      import('cloudflare:workers'),
      import('@/db'),
      import('drizzle-orm'),
      import('@/db/schema'),
      import('./server'),
      import('./review'),
      import('@/lib/telegram/log-format'),
      import('@/lib/telegram/logging'),
      import('@/lib/format'),
    ])

    const database = db(env.meriksirat_d1 as D1Database)
    const row = await database
      .select()
      .from(schema.album)
      .where(
        and(eq(schema.album.id, data.albumId), isNull(schema.album.deletedAt))
      )
      .get()
    if (!row) throw new UserError('Album not found')

    const { user: currentUser, access } = await resolveAlbumAccess(
      getRequestHeaders(),
      row
    )
    requireAccess(access, ['owner', 'editor', 'manager'])
    if (!currentUser) throw new UserError('Unauthorized')

    if (!canSubmitAlbumForReview(row.reviewStatus)) {
      throw new UserError(
        row.reviewStatus === 'awaiting_review'
          ? 'This album is already awaiting review.'
          : 'This album is already approved.'
      )
    }

    const updated = await database
      .update(schema.album)
      .set({
        reviewStatus: 'awaiting_review',
        reviewFeedback: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.album.id, row.id),
          isNull(schema.album.deletedAt),
          inArray(schema.album.reviewStatus, ['draft', 'revision_required'])
        )
      )
      .returning({ id: schema.album.id })
      .get()

    if (!updated) {
      throw new UserError('Album review status changed. Please refresh.')
    }

    const origin = siteOrigin(env.BETTER_AUTH_URL)
    const albumLink = origin
      ? `\n\n<a href="${escapeHtml(`${origin}/albums/${row.id}`)}">Open album</a>`
      : ''

    await notifyPermissionHolders({
      database,
      permission: 'canReviewAlbums',
      excludeUserIds: [currentUser.id],
      botToken: env.TELEGRAM_MEMBER_BOT_TOKEN,
      htmlText: `📤 <b>Album submitted for review</b>\n\n<b>${escapeHtml(row.title)}</b>\nSubmitted by ${escapeHtml(currentUser.name)}${albumLink}`,
    })

    await logAlbumActivityByUser(currentUser.id, {
      albumId: row.id,
      albumTitle: row.title,
      action: 'submitted_for_review',
      details: row.requestId
        ? [`Linked to Request #${row.requestId}`]
        : undefined,
    })

    return { success: true }
  })

export const approveAlbumFn = createServerFn({ method: 'POST' })
  .validator(ApproveAlbumSchema)
  .handler(async ({ data }) => {
    const [
      { adminContext },
      { env },
      { and, eq, isNull },
      schema,
      { canApproveAlbum },
      { invalidatePublicAlbumList },
      { escapeHtml },
      { logAlbumActivityByUser },
      { siteOrigin },
    ] = await Promise.all([
      import('@/lib/admin/server'),
      import('cloudflare:workers'),
      import('drizzle-orm'),
      import('@/db/schema'),
      import('./review'),
      import('./server'),
      import('@/lib/telegram/log-format'),
      import('@/lib/telegram/logging'),
      import('@/lib/format'),
    ])

    const { database, admin: adminUser } = await adminContext('canReviewAlbums')

    const row = await database
      .select()
      .from(schema.album)
      .where(
        and(eq(schema.album.id, data.albumId), isNull(schema.album.deletedAt))
      )
      .get()
    if (!row) throw new UserError('Album not found or has been deleted.')
    if (row.reviewStatus !== 'awaiting_review') {
      throw new UserError('Only albums awaiting review can be approved.')
    }

    const coAuthors = await database
      .select({ userId: schema.albumMember.userId })
      .from(schema.albumMember)
      .where(eq(schema.albumMember.albumId, row.id))
      .all()

    if (
      !canApproveAlbum({
        reviewerId: adminUser.id,
        reviewerRole: adminUser.role,
        ownerUserId: row.ownerUserId,
        coAuthorIds: coAuthors.map((c) => c.userId),
      })
    ) {
      throw new UserError('You cannot approve an album you authored.')
    }

    const now = new Date()

    const updated = await database
      .update(schema.album)
      .set({
        reviewStatus: 'approved',
        reviewFeedback: null,
        reviewedAt: now,
        reviewedBy: adminUser.id,
        listed: false,
        countsTowardSemesterTotal: false,
        publicationDecidedAt: null,
        publicationDecidedBy: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(schema.album.id, row.id),
          isNull(schema.album.deletedAt),
          eq(schema.album.reviewStatus, 'awaiting_review')
        )
      )
      .returning({ id: schema.album.id })
      .get()

    if (!updated) {
      throw new UserError('Album review status changed. Please refresh.')
    }

    await invalidatePublicAlbumList()

    const origin = siteOrigin(env.BETTER_AUTH_URL)
    const albumLink = origin
      ? `\n\n<a href="${escapeHtml(`${origin}/albums/${row.id}`)}">Open album</a>`
      : ''

    await notifyAlbumAuthors({
      database,
      albumId: row.id,
      ownerUserId: row.ownerUserId,
      excludeUserId: adminUser.id,
      botToken: env.TELEGRAM_MEMBER_BOT_TOKEN,
      htmlText:
        [
          `✅ <b>Album quality approved</b>`,
          '',
          `<b>${escapeHtml(row.title)}</b>`,
          'Sent to Internal for listing, semester credit, and Telegram posting.',
        ].join('\n') + albumLink,
    })

    await notifyPermissionHolders({
      database,
      permission: 'canApprovePublication',
      excludeUserIds: [adminUser.id],
      botToken: env.TELEGRAM_MEMBER_BOT_TOKEN,
      htmlText: `📣 <b>Album ready for Internal publish &amp; credit</b>\n\n<b>${escapeHtml(row.title)}</b> passed QT quality review.${albumLink}`,
    })

    await logAlbumActivityByUser(adminUser.id, {
      albumId: row.id,
      albumTitle: row.title,
      action: 'approved',
      details: ['Quality approved by QT'],
    })

    return { success: true }
  })

export const publishAlbumFn = createServerFn({ method: 'POST' })
  .validator(PublishAlbumSchema)
  .handler(async ({ data }) => {
    const [
      { adminContext },
      { env },
      { and, eq, isNull },
      schema,
      { loadSettings },
      { invalidatePublicAlbumList },
      { TelegramAPI },
      { escapeHtml },
      { logAlbumActivityByUser },
      { siteOrigin },
    ] = await Promise.all([
      import('@/lib/admin/server'),
      import('cloudflare:workers'),
      import('drizzle-orm'),
      import('@/db/schema'),
      import('@/lib/booking/load-settings'),
      import('./server'),
      import('@/lib/telegram/api'),
      import('@/lib/telegram/log-format'),
      import('@/lib/telegram/logging'),
      import('@/lib/format'),
    ])

    const { database, admin: adminUser } = await adminContext(
      'canApprovePublication'
    )

    const row = await database
      .select()
      .from(schema.album)
      .where(
        and(eq(schema.album.id, data.albumId), isNull(schema.album.deletedAt))
      )
      .get()
    if (!row) throw new UserError('Album not found or has been deleted.')
    if (row.reviewStatus !== 'approved') {
      throw new UserError(
        'Albums must pass QT quality review before Internal can publish or credit them.'
      )
    }

    let postedChannelId: string | null = null
    if (data.postToTelegram) {
      if (!data.listed) {
        throw new UserError(
          'Only listed albums can be posted to the public Telegram channel.'
        )
      }
      const postText = data.telegramText?.trim() ?? ''
      if (!postText) {
        throw new UserError('Post text cannot be empty.')
      }
      const settingsRow = await loadSettings(database)
      const channelId = settingsRow.publicTelegramChannelId?.trim()
      if (!channelId) {
        throw new UserError(
          'Public Telegram channel is not configured. Set it in Settings → Albums.'
        )
      }
      if (!env.TELEGRAM_MEMBER_BOT_TOKEN) {
        throw new UserError('Member Telegram bot token is not configured.')
      }
      const telegram = new TelegramAPI(env.TELEGRAM_MEMBER_BOT_TOKEN)
      try {
        await telegram.sendMessage(channelId, postText, { parse_mode: 'HTML' })
      } catch (error) {
        throw new UserError(
          `Could not post to Telegram channel (${channelId}): ${error instanceof Error ? error.message : 'delivery failed'}`
        )
      }
      postedChannelId = channelId
    }

    const coAuthors = await database
      .select({ userId: schema.albumMember.userId })
      .from(schema.albumMember)
      .where(eq(schema.albumMember.albumId, row.id))
      .all()

    const now = new Date()
    const confirmedSet = new Set(data.confirmedCoAuthorIds)

    await database
      .update(schema.album)
      .set({
        listed: data.listed,
        countsTowardSemesterTotal: data.countsTowardSemesterTotal,
        publicationDecidedAt: now,
        publicationDecidedBy: adminUser.id,
        ...(postedChannelId ? { postedAt: now, postedBy: adminUser.id } : {}),
        updatedAt: now,
      })
      .where(eq(schema.album.id, row.id))

    for (const coAuthor of coAuthors) {
      await database
        .update(schema.albumMember)
        .set({ coAuthorApproved: confirmedSet.has(coAuthor.userId) })
        .where(
          and(
            eq(schema.albumMember.albumId, row.id),
            eq(schema.albumMember.userId, coAuthor.userId)
          )
        )
    }

    await invalidatePublicAlbumList()

    const origin = siteOrigin(env.BETTER_AUTH_URL)
    const albumLink = origin
      ? `\n\n<a href="${escapeHtml(`${origin}/albums/${row.id}`)}">Open album</a>`
      : ''

    if (postedChannelId) {
      await notifyAlbumAuthors({
        database,
        albumId: row.id,
        ownerUserId: row.ownerUserId,
        excludeUserId: adminUser.id,
        botToken: env.TELEGRAM_MEMBER_BOT_TOKEN,
        htmlText: `📣 <b>Your album was posted to Telegram!</b>\n\n<b>${escapeHtml(row.title)}</b>${albumLink}`,
      })
    } else if (!row.publicationDecidedAt) {
      await notifyAlbumAuthors({
        database,
        albumId: row.id,
        ownerUserId: row.ownerUserId,
        excludeUserId: adminUser.id,
        botToken: env.TELEGRAM_MEMBER_BOT_TOKEN,
        htmlText:
          [
            `✅ <b>Album publication &amp; credit saved</b>`,
            '',
            `<b>${escapeHtml(row.title)}</b>`,
            data.listed
              ? 'Listed in /albums'
              : 'Kept unlisted (accessible by direct link)',
            data.countsTowardSemesterTotal
              ? 'Counts toward semester total'
              : 'Does not count toward semester total',
          ].join('\n') + albumLink,
      })
    }

    const confirmedCount = coAuthors.filter((c) =>
      confirmedSet.has(c.userId)
    ).length

    await logAlbumActivityByUser(adminUser.id, {
      albumId: row.id,
      albumTitle: row.title,
      action: postedChannelId
        ? 'posted_to_telegram'
        : 'review_settings_updated',
      details: [
        data.listed ? 'Listed in /albums' : 'Unlisted',
        data.countsTowardSemesterTotal
          ? 'Counts toward semester total'
          : 'Does not count toward semester total',
        ...(coAuthors.length > 0
          ? [`Co-authors confirmed: ${confirmedCount}/${coAuthors.length}`]
          : []),
        ...(postedChannelId ? [`Channel: ${postedChannelId}`] : []),
      ],
    })

    return { success: true }
  })

export const requestAlbumRevisionFn = createServerFn({ method: 'POST' })
  .validator(RequestAlbumRevisionSchema)
  .handler(async ({ data }) => {
    const [
      { adminContext },
      { env },
      { and, eq, inArray, isNull },
      schema,
      { defaultRevisionDeadlineIso },
      { invalidatePublicAlbumList },
      { isRequestOpen },
      { escapeHtml },
      { logAlbumActivityByUser },
      { formatDate, siteOrigin },
    ] = await Promise.all([
      import('@/lib/admin/server'),
      import('cloudflare:workers'),
      import('drizzle-orm'),
      import('@/db/schema'),
      import('./review'),
      import('./server'),
      import('@/lib/requests/status'),
      import('@/lib/telegram/log-format'),
      import('@/lib/telegram/logging'),
      import('@/lib/format'),
    ])

    const { database, admin: adminUser } = await adminContext('canReviewAlbums')

    const row = await database
      .select()
      .from(schema.album)
      .where(
        and(eq(schema.album.id, data.albumId), isNull(schema.album.deletedAt))
      )
      .get()
    if (!row) throw new UserError('Album not found or has been deleted.')
    if (
      row.reviewStatus !== 'awaiting_review' &&
      row.reviewStatus !== 'approved'
    ) {
      throw new UserError(
        'Only albums awaiting review or approved can be sent back for revision.'
      )
    }

    const now = new Date()
    const updated = await database
      .update(schema.album)
      .set({
        reviewStatus: 'revision_required',
        reviewFeedback: data.feedback,
        reviewedAt: now,
        reviewedBy: adminUser.id,
        listed: false,
        countsTowardSemesterTotal: false,
        publicationDecidedAt: null,
        publicationDecidedBy: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(schema.album.id, row.id),
          isNull(schema.album.deletedAt),
          inArray(schema.album.reviewStatus, ['awaiting_review', 'approved'])
        )
      )
      .returning({ id: schema.album.id })
      .get()

    if (!updated) {
      throw new UserError('Album review status changed. Please refresh.')
    }

    let updatedDeadline: Date | null = null
    if (row.requestId !== null) {
      const linkedRequest = await database
        .select({
          id: schema.photoRequest.id,
          defaultDeadline: schema.photoRequest.defaultDeadline,
          cancelledAt: schema.photoRequest.cancelledAt,
          completedAt: schema.photoRequest.completedAt,
          rejectedAt: schema.photoRequest.rejectedAt,
        })
        .from(schema.photoRequest)
        .where(eq(schema.photoRequest.id, row.requestId))
        .get()

      if (linkedRequest && isRequestOpen(linkedRequest)) {
        const coAuthors = await database
          .select({ userId: schema.albumMember.userId })
          .from(schema.albumMember)
          .where(eq(schema.albumMember.albumId, row.id))
          .all()
        const authorIds = [
          ...new Set([row.ownerUserId, ...coAuthors.map((c) => c.userId)]),
        ]

        const deadlineIso =
          data.revisionDeadline ??
          defaultRevisionDeadlineIso(linkedRequest.defaultDeadline, now)
        updatedDeadline = new Date(`${deadlineIso}T00:00:00.000Z`)

        await database
          .update(schema.requestPhotographer)
          .set({
            deadline: updatedDeadline,
            reminder3dSentAt: null,
            reminderDueDaySentAt: null,
            reminderOverdueSentAt: null,
            overdueInternalNotifiedAt: null,
          })
          .where(
            and(
              eq(schema.requestPhotographer.requestId, linkedRequest.id),
              eq(schema.requestPhotographer.status, 'assigned'),
              inArray(schema.requestPhotographer.photographerUserId, authorIds)
            )
          )
      }
    }

    await invalidatePublicAlbumList()

    const origin = siteOrigin(env.BETTER_AUTH_URL)
    const albumLink = origin
      ? `\n\n<a href="${escapeHtml(`${origin}/albums/${row.id}`)}">Open album</a>`
      : ''

    await notifyAlbumAuthors({
      database,
      albumId: row.id,
      ownerUserId: row.ownerUserId,
      excludeUserId: adminUser.id,
      botToken: env.TELEGRAM_MEMBER_BOT_TOKEN,
      htmlText:
        [
          `🟠 <b>Revision requested</b>`,
          '',
          `<b>${escapeHtml(row.title)}</b>`,
          `Feedback: ${escapeHtml(data.feedback)}`,
          ...(updatedDeadline
            ? [`⏳ New deadline: ${escapeHtml(formatDate(updatedDeadline))}`]
            : []),
        ].join('\n') + albumLink,
    })

    await logAlbumActivityByUser(adminUser.id, {
      albumId: row.id,
      albumTitle: row.title,
      action: 'revision_requested',
      details: [
        `Feedback: ${data.feedback}`,
        ...(updatedDeadline
          ? [`New deadline: ${formatDate(updatedDeadline)}`]
          : []),
      ],
    })

    return { success: true }
  })
