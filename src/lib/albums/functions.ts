import { createServerFn } from '@tanstack/react-start'
import {
  ALBUM_CREATE_MIN_CLEARANCE,
  AcceptFewerPhotosSchema,
  AlbumIdSchema,
  AlbumListQuerySchema,
  ClaimEditAccessSchema,
  ConfirmPhotoUploadsSchema,
  CreateAlbumSchema,
  CreateUploadSessionsSchema,
  DeletePhotoSchema,
  PhotoDetailsSchema,
  RemoveMemberSchema,
  SetCoverPhotoSchema,
  UpdateAlbumSchema,
} from './types'
import type {
  AdminAlbumListResponse,
  AlbumAccessLevel,
  AlbumAuthorRow,
  AlbumDetail,
  AlbumListPage,
  AlbumPhotoDetails,
  UploadConfirmResult,
  UploadSessionResult,
} from './types'
import { AdminAlbumSearchSchema } from '@/lib/search-params'
import { planDuplicateCheck } from './upload-dedupe'
import { UserError } from '@/lib/user-error'

type Database = ReturnType<(typeof import('@/db'))['db']>

async function loadAlbumOrNull(database: Database, albumId: string) {
  const { album } = await import('@/db/schema')
  const { eq } = await import('drizzle-orm')
  return database.select().from(album).where(eq(album.id, albumId)).get()
}

async function loadAlbum(database: Database, albumId: string) {
  const row = await loadAlbumOrNull(database, albumId)
  if (!row || row.deletedAt) throw new UserError('Album not found')
  return row
}

async function albumContext(albumId: string, allowed: AlbumAccessLevel[]) {
  const { getRequestHeaders } = await import('@tanstack/react-start/server')
  const { env } = await import('cloudflare:workers')
  const { db } = await import('@/db')
  const { resolveAlbumAccess, requireAccess } = await import('./server')
  const headers = getRequestHeaders()
  const database = db(env.meriksirat_d1 as D1Database)
  const row = await loadAlbum(database, albumId)
  const { user, access } = await resolveAlbumAccess(headers, row)
  requireAccess(access, allowed)
  return { database, headers, row, user, access }
}

async function resolveMonthFolder(
  accessToken: string
): Promise<{ id: string }> {
  const { getOrCreateDriveFolder } = await import('@/lib/google/google-drive')
  const now = new Date()
  const year = String(now.getUTCFullYear())
  const monthName = now.toLocaleString('en-US', {
    month: 'long',
    timeZone: 'UTC',
  })
  const month = `${String(now.getUTCMonth() + 1).padStart(2, '0')}-${monthName}`

  const albumsRoot = await getOrCreateDriveFolder(
    accessToken,
    'NU Image Albums',
    'root'
  )
  const yearFolder = await getOrCreateDriveFolder(
    accessToken,
    year,
    albumsRoot.id
  )
  return getOrCreateDriveFolder(accessToken, month, yearFolder.id)
}

export const createAlbumFn = createServerFn({ method: 'POST' })
  .validator(CreateAlbumSchema)
  .handler(async ({ data }): Promise<{ id: string }> => {
    const { getRequestHeaders } = await import('@tanstack/react-start/server')
    const { env } = await import('cloudflare:workers')
    const { db } = await import('@/db')
    const { album, photoRequest, requestPhotographer, user } =
      await import('@/db/schema')
    const { getGoogleAccessToken } =
      await import('@/lib/google/google-calendar-auth')
    const { createDriveFolder, setAnyoneReader } =
      await import('@/lib/google/google-drive')
    const { getSessionUser } = await import('./server')
    const { hasAnyPermission } = await import('@/lib/roles/permissions')
    const { newAlbumId, newShareToken } = await import('./ids')
    const { and, sql, eq, isNull } = await import('drizzle-orm')

    const headers = getRequestHeaders()
    const currentUser = await getSessionUser(headers)
    if (!currentUser) throw new UserError('Unauthorized')
    if (currentUser.clearanceLevel < ALBUM_CREATE_MIN_CLEARANCE) {
      throw new UserError(
        `Album creation requires clearance level ${ALBUM_CREATE_MIN_CLEARANCE} or higher`
      )
    }

    const database = db(env.meriksirat_d1 as D1Database)
    const { assertAccess } = await import('@/lib/access/server')
    await assertAccess(
      database,
      currentUser.id,
      'canCreateAlbum',
      'Only club members can create albums'
    )

    let eventName = data.event.trim()
    let eventDate: Date
    let linkedRequestId: number | null = null

    if (data.requestId != null) {
      const req = await database
        .select({
          id: photoRequest.id,
          eventName: photoRequest.eventName,
          eventDate: photoRequest.eventDate,
        })
        .from(photoRequest)
        .where(
          and(
            eq(photoRequest.id, data.requestId),
            isNull(photoRequest.cancelledAt),
            isNull(photoRequest.rejectedAt)
          )
        )
        .get()
      if (!req) {
        throw new UserError('Selected photography request was not found.')
      }

      const isStaff = hasAnyPermission(currentUser, [
        'canManageAlbums',
        'canReviewAlbums',
        'canManageRequests',
      ])
      if (!isStaff) {
        const slot = await database
          .select({ id: requestPhotographer.id })
          .from(requestPhotographer)
          .where(
            and(
              eq(requestPhotographer.requestId, req.id),
              eq(requestPhotographer.photographerUserId, currentUser.id),
              eq(requestPhotographer.status, 'assigned')
            )
          )
          .get()
        if (!slot) {
          throw new UserError(
            'You can only link an album to a request you are a photographer on.'
          )
        }
      }

      linkedRequestId = req.id
      eventName = req.eventName
      eventDate = req.eventDate
    } else {
      if (!eventName) throw new UserError('Event is required')
      eventDate = new Date(data.eventDate)
      if (!data.eventDate.trim() || Number.isNaN(eventDate.getTime())) {
        throw new UserError('Event date is required')
      }
    }

    const accessToken = await getGoogleAccessToken()
    const monthFolder = await resolveMonthFolder(accessToken)
    const folder = await createDriveFolder(
      accessToken,
      data.title,
      monthFolder.id,
      data.description
    )

    // Public folder: photos are served straight from Google's CDN.
    await setAnyoneReader(accessToken, folder.id)

    const albumId = newAlbumId()

    await database.insert(album).values({
      id: albumId,
      ownerUserId: currentUser.id,
      title: data.title,
      description: data.description ?? '',
      event: eventName,
      eventDate,
      requestId: linkedRequestId,
      reviewStatus: 'draft',
      listed: false,
      countsTowardSemesterTotal: linkedRequestId !== null,
      driveFolderId: folder.id,
      editShareToken: newShareToken(),
    })

    await database
      .update(user)
      .set({ albumCount: sql`${user.albumCount} + 1` })
      .where(eq(user.id, currentUser.id))

    const { invalidatePublicAlbumList } = await import('./server')
    await invalidatePublicAlbumList()

    const { logAlbumActivityByUser } = await import('@/lib/telegram/logging')
    await logAlbumActivityByUser(currentUser.id, {
      albumId,
      albumTitle: data.title,
      action: 'created',
      details: linkedRequestId
        ? [`Linked to Request #${linkedRequestId}`]
        : undefined,
    })

    return { id: albumId }
  })

export const getMyAlbumsFn = createServerFn({ method: 'GET' })
  .validator(AlbumListQuerySchema)
  .handler(async ({ data }): Promise<AlbumListPage> => {
    const { getRequestHeaders } = await import('@tanstack/react-start/server')
    const { env } = await import('cloudflare:workers')
    const { db } = await import('@/db')
    const { album, albumMember } = await import('@/db/schema')
    const { and, eq, inArray, ne, or } = await import('drizzle-orm')
    const { getSessionUser } = await import('./server')
    const { listAlbumsPaginated } = await import('./list')

    const currentUser = await getSessionUser(getRequestHeaders())
    if (!currentUser) return { albums: [], nextCursor: null }
    const me = currentUser.id
    const database = db(env.meriksirat_d1 as D1Database)

    // D1 caps bound parameters at 100/query, so membership is expressed as a
    // subquery rather than an in-memory id list.
    const memberAlbums = database
      .select({ albumId: albumMember.albumId })
      .from(albumMember)
      .where(eq(albumMember.userId, me))

    return listAlbumsPaginated({
      database,
      baseWhere: or(eq(album.ownerUserId, me), inArray(album.id, memberAlbums)),
      ownershipWhere: (ownership) =>
        ownership === 'owner'
          ? eq(album.ownerUserId, me)
          : and(ne(album.ownerUserId, me), inArray(album.id, memberAlbums)),
      me,
      query: data,
    })
  })

export const getPublicAlbumsFn = createServerFn({ method: 'GET' })
  .validator(AlbumListQuerySchema)
  .handler(async ({ data }): Promise<AlbumListPage> => {
    const { getRequestHeaders } = await import('@tanstack/react-start/server')
    const { env } = await import('cloudflare:workers')
    const { db } = await import('@/db')
    const { rateLimit } = await import('@/lib/ratelimit')

    const headers = getRequestHeaders()

    // Public albums are listed without authentication — anyone with the link
    // can browse the gallery. Every album is listed, so the ownership filter
    // does not apply. Rate-limited per IP to stop a
    // scripted client from hammering D1 reads.
    const limit = await rateLimit(headers, 'rl_public_albums')
    if (!limit.allowed) {
      throw new UserError(
        `Too many requests. Try again in ${limit.retryAfterSeconds} seconds.`
      )
    }

    const database = db(env.meriksirat_d1 as D1Database)

    // The page is fully viewer-independent, so serve it from the short-lived
    // edge cache when possible (see server.ts). Heart counts change on every
    // click, so they are always read fresh from D1 and laid over the cache.
    const { getCachedPublicPage, setCachedPublicPage } =
      await import('./server')
    const { listAlbumsPaginated, withLiveHeartCounts } = await import('./list')
    const cachedPage = (await getCachedPublicPage(data)) as AlbumListPage | null
    if (cachedPage) return withLiveHeartCounts(database, cachedPage)

    const { album } = await import('@/db/schema')
    const { and, eq } = await import('drizzle-orm')
    const page = await listAlbumsPaginated({
      database,
      baseWhere: and(
        eq(album.reviewStatus, 'approved'),
        eq(album.listed, true)
      ),
      ownershipWhere: () => undefined,
      ownershipOverride: 'co-author',
      query: data,
    })
    await setCachedPublicPage(data, page)
    return page
  })

export const getAllAlbumsFn = createServerFn({ method: 'GET' })
  .validator(AdminAlbumSearchSchema)
  .handler(async ({ data }): Promise<AdminAlbumListResponse> => {
    const { adminContext } = await import('@/lib/admin/server')
    const { listAdminAlbums } = await import('./admin-list')
    const { database } = await adminContext([
      'canManageAlbums',
      'canManageStorage',
      'canReviewAlbums',
      'canApprovePublication',
    ])
    return listAdminAlbums(database, data)
  })

export const getAlbumAuthorsFn = createServerFn({ method: 'GET' })
  .validator(AlbumIdSchema)
  .handler(async ({ data }): Promise<AlbumAuthorRow[]> => {
    const { adminContext } = await import('@/lib/admin/server')
    const { loadRolesForUsers } = await import('@/lib/roles/server')
    const { album, albumMember, user } = await import('@/db/schema')
    const { asc, eq } = await import('drizzle-orm')
    const { database } = await adminContext([
      'canManageAlbums',
      'canManageStorage',
      'canReviewAlbums',
      'canApprovePublication',
    ])

    const row = await database
      .select({ ownerUserId: album.ownerUserId })
      .from(album)
      .where(eq(album.id, data.albumId))
      .get()
    if (!row) return []

    const columns = {
      userId: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
      role: user.role,
      status: user.status,
      clearanceLevel: user.clearanceLevel,
      telegramUsername: user.telegramUsername,
      telegramChatId: user.telegramChatId,
    }
    const [owner, members] = await Promise.all([
      database
        .select(columns)
        .from(user)
        .where(eq(user.id, row.ownerUserId))
        .get(),
      database
        .select({
          ...columns,
          coAuthorApproved: albumMember.coAuthorApproved,
        })
        .from(albumMember)
        .innerJoin(user, eq(albumMember.userId, user.id))
        .where(eq(albumMember.albumId, data.albumId))
        .orderBy(asc(albumMember.createdAt))
        .all(),
    ])

    const allUserIds = [
      ...(owner ? [owner.userId] : []),
      ...members.map((m) => m.userId),
    ]
    const rolesByUser = await loadRolesForUsers(database, allUserIds)

    const toRow = (
      u: NonNullable<typeof owner>,
      authorRole: AlbumAuthorRow['authorRole'],
      coAuthorApproved: boolean
    ): AlbumAuthorRow => ({
      userId: u.userId,
      name: u.name,
      email: u.email,
      image: u.image,
      authorRole,
      coAuthorApproved,
      role: u.role,
      roles: rolesByUser.get(u.userId) ?? [],
      status: u.status,
      clearanceLevel: u.clearanceLevel,
      telegramUsername: u.telegramUsername,
      telegramLinked: !!u.telegramChatId,
    })

    return [
      ...(owner ? [toRow(owner, 'owner', true)] : []),
      ...members
        .filter((m) => m.userId !== row.ownerUserId)
        .map((m) => toRow(m, 'co-author', m.coAuthorApproved)),
    ]
  })

export const getAlbumFn = createServerFn({ method: 'GET' })
  .validator(AlbumIdSchema)
  .handler(async ({ data }): Promise<AlbumDetail | null> => {
    const { getRequestHeaders } = await import('@tanstack/react-start/server')
    const { env } = await import('cloudflare:workers')
    const { db } = await import('@/db')

    const headers = getRequestHeaders()
    const database = db(env.meriksirat_d1 as D1Database)

    // Guests are rate-limited per IP before any Drive or D1 work so a scripted
    // client cannot probe albums or burn Drive quota. Authenticated users are
    // unlimited (members on a shared campus NAT must not be throttled).
    const { getSessionUser, resolveAlbumAccess } = await import('./server')
    const { buildAlbumCore, buildTombstoneDetail, loadAlbumDetail } =
      await import('./detail')
    if (!(await getSessionUser(headers))) {
      const { rateLimit } = await import('@/lib/ratelimit')
      const limit = await rateLimit(headers, 'rl_album_detail')
      if (!limit.allowed) {
        throw new UserError(
          `Too many requests. Try again in ${limit.retryAfterSeconds} seconds.`
        )
      }
    }

    const row = await loadAlbumOrNull(database, data.albumId)
    if (!row) return null

    const { user: currentUser, access } = await resolveAlbumAccess(headers, row)
    if (row.deletedAt) return buildTombstoneDetail(row)

    const core = await buildAlbumCore(database, row)

    return loadAlbumDetail(database, core, row, access, currentUser)
  })

export const getPhotoDetailsFn = createServerFn({ method: 'GET' })
  .validator(PhotoDetailsSchema)
  .handler(async ({ data }): Promise<AlbumPhotoDetails | null> => {
    const { getRequestHeaders } = await import('@tanstack/react-start/server')
    const { env } = await import('cloudflare:workers')
    const { db } = await import('@/db')
    const { getSessionUser } = await import('./server')
    const { findStoredFile } = await import('./listing-store')
    const { driveFileToPhotoDetails } = await import('./drive-photo')

    const headers = getRequestHeaders()
    if (!(await getSessionUser(headers))) {
      const { rateLimit } = await import('@/lib/ratelimit')
      const limit = await rateLimit(headers, 'rl_album_detail')
      if (!limit.allowed) {
        throw new UserError(
          `Too many requests. Try again in ${limit.retryAfterSeconds} seconds.`
        )
      }
    }

    const database = db(env.meriksirat_d1 as D1Database)
    const row = await loadAlbumOrNull(database, data.albumId)
    if (!row || row.deletedAt) return null
    const file = await findStoredFile(database, row.id, data.fileId)
    return file ? driveFileToPhotoDetails(file) : null
  })

export const refreshAlbumFn = createServerFn({ method: 'POST' })
  .validator(AlbumIdSchema)
  .handler(async ({ data }): Promise<AlbumDetail | null> => {
    const { buildAlbumCore, loadAlbumDetail } = await import('./detail')

    const {
      database,
      headers,
      row,
      user: currentUser,
      access,
    } = await albumContext(data.albumId, ['owner', 'editor', 'manager'])

    // Refreshing re-lists every volume from the Drive API, so cap how often a
    // user can trigger it.
    if (currentUser?.id) {
      const { rateLimit } = await import('@/lib/ratelimit')
      const rl = await rateLimit(headers, 'rl_refresh_album', currentUser.id)
      if (!rl.allowed) {
        throw new UserError(
          'Too many refresh requests. Please try again shortly.'
        )
      }
    }

    // The listing is overwritten rather than cleared, so a failed listing
    // keeps its last good photos.
    const core = await buildAlbumCore(database, row)
    return loadAlbumDetail(database, core, row, access, currentUser, {
      force: true,
    })
  })

export const acceptFewerPhotosFn = createServerFn({ method: 'POST' })
  .validator(AcceptFewerPhotosSchema)
  .handler(async ({ data }) => {
    const { volume } = await import('@/db/schema')
    const { and, eq, sql } = await import('drizzle-orm')
    const { planAccept } = await import('./count-warning')
    const { loadAlbumListing } = await import('./listing-server')

    const {
      database,
      row,
      user: currentUser,
    } = await albumContext(data.albumId, ['owner', 'manager'])

    const isAdmin = currentUser?.role === 'admin'
    if (!currentUser || (!isAdmin && row.ownerUserId !== currentUser.id)) {
      throw new UserError('Only the album owner or an admin can accept this.')
    }
    const { volumeIdFromSourceKey } = await import('./listing')
    const volumeId = volumeIdFromSourceKey(data.volumeKey)
    if (!volumeId) {
      throw new UserError('This volume has no fewer-photos warning to accept.')
    }

    const listing = await loadAlbumListing(database, row, { force: true })
    const plan = planAccept({
      listing,
      volumeKey: data.volumeKey,
      now: Date.now(),
    })
    if (!plan.ok) throw new UserError(plan.message)

    await database
      .update(volume)
      .set({
        expectedCount: sql`MIN(${volume.expectedCount}, ${plan.expected.count})`,
        expectedBytes: sql`MIN(${volume.expectedBytes}, ${plan.expected.bytes})`,
      })
      .where(and(eq(volume.albumId, row.id), eq(volume.id, volumeId)))

    return { success: true }
  })

export const deleteGoneAlbumFn = createServerFn({ method: 'POST' })
  .validator(AlbumIdSchema)
  .handler(async ({ data }) => {
    const { getGoogleAccessToken } =
      await import('@/lib/google/google-calendar-auth')
    const { getDriveFolderState } = await import('@/lib/google/google-drive')
    const { folderCheckVerdict, canDeleteGoneAlbum } =
      await import('./folder-warning')
    const { tombstoneGoneAlbum } = await import('./remove')

    const {
      database,
      row,
      user: currentUser,
    } = await albumContext(data.albumId, ['manager'])

    const isAdmin = currentUser?.role === 'admin'
    if (!currentUser || !isAdmin) {
      throw new UserError('Only an admin can delete this album.')
    }

    const accessToken = await getGoogleAccessToken()
    let verdict: ReturnType<typeof folderCheckVerdict>
    try {
      verdict = folderCheckVerdict({
        state: await getDriveFolderState(accessToken, row.driveFolderId),
      })
    } catch (error) {
      verdict = folderCheckVerdict({ error })
    }
    const decision = canDeleteGoneAlbum(verdict, { isAdmin })
    if (!decision.ok) throw new UserError(decision.message)

    await tombstoneGoneAlbum(database, row)

    const { logAlbumActivityByUser } = await import('@/lib/telegram/logging')
    await logAlbumActivityByUser(currentUser.id, {
      albumId: data.albumId,
      albumTitle: row.title,
      action: 'deleted',
    })

    return { success: true }
  })

export const updateAlbumFn = createServerFn({ method: 'POST' })
  .validator(UpdateAlbumSchema)
  .handler(async ({ data }) => {
    const { album, photoRequest, requestPhotographer } =
      await import('@/db/schema')
    const { and, eq, isNull } = await import('drizzle-orm')
    const { invalidatePublicAlbumList } = await import('./server')
    const { canEditAlbumRequestLink } = await import('./review')
    const { hasAnyPermission } = await import('@/lib/roles/permissions')
    const { getGoogleAccessToken } =
      await import('@/lib/google/google-calendar-auth')
    const { renameDriveFile, DriveNotFoundError } =
      await import('@/lib/google/google-drive')

    const {
      database,
      row,
      user: currentUser,
    } = await albumContext(data.albumId, ['owner', 'editor', 'manager'])

    const canManageOrReview = hasAnyPermission(currentUser, [
      'canManageAlbums',
      'canReviewAlbums',
      'canManageRequests',
    ])

    let nextRequestId: number | null | undefined = undefined
    let lockedEvent: string | undefined = undefined
    let lockedEventDate: Date | undefined = undefined

    if (data.requestId !== undefined && data.requestId !== row.requestId) {
      if (
        !canEditAlbumRequestLink({
          reviewStatus: row.reviewStatus,
          canManageOrReview,
        })
      ) {
        throw new UserError(
          'Only staff can change the linked request after an album is approved.'
        )
      }

      if (data.requestId === null) {
        nextRequestId = null
      } else {
        const req = await database
          .select({
            id: photoRequest.id,
            eventName: photoRequest.eventName,
            eventDate: photoRequest.eventDate,
          })
          .from(photoRequest)
          .where(
            and(
              eq(photoRequest.id, data.requestId),
              isNull(photoRequest.cancelledAt),
              isNull(photoRequest.rejectedAt)
            )
          )
          .get()
        if (!req) {
          throw new UserError('Selected photography request was not found.')
        }
        if (!canManageOrReview && currentUser) {
          const slot = await database
            .select({ id: requestPhotographer.id })
            .from(requestPhotographer)
            .where(
              and(
                eq(requestPhotographer.requestId, req.id),
                eq(requestPhotographer.photographerUserId, currentUser.id),
                eq(requestPhotographer.status, 'assigned')
              )
            )
            .get()
          if (!slot) {
            throw new UserError(
              'You can only link an album to a request you are a photographer on.'
            )
          }
        }
        nextRequestId = req.id
        lockedEvent = req.eventName
        lockedEventDate = req.eventDate
      }
    }

    const effectiveRequestId =
      nextRequestId !== undefined ? nextRequestId : row.requestId

    // Keep the Drive folder name in sync with the album title.
    if (data.title !== undefined && data.title.trim() !== row.title) {
      const accessToken = await getGoogleAccessToken()
      try {
        await renameDriveFile(accessToken, row.driveFolderId, data.title.trim())
      } catch (error) {
        if (error instanceof DriveNotFoundError) {
          throw new UserError(
            'The album folder was deleted from Google Drive, so it cannot be renamed.'
          )
        }
        throw new UserError('Failed to rename the Drive folder')
      }
    }

    if (
      data.description !== undefined &&
      data.description !== row.description
    ) {
      const { setDriveDescription } = await import('@/lib/google/google-drive')
      try {
        await setDriveDescription(
          await getGoogleAccessToken(),
          row.driveFolderId,
          data.description
        )
      } catch {
        // The folder note is a convenience; the album text still saves.
      }
    }

    const updates: Record<string, unknown> = {}
    if (data.title !== undefined) updates.title = data.title
    if (data.description !== undefined) updates.description = data.description
    if (nextRequestId !== undefined) {
      updates.requestId = nextRequestId
      if (lockedEvent !== undefined && lockedEventDate !== undefined) {
        updates.event = lockedEvent
        updates.eventDate = lockedEventDate
      }
    }
    if (effectiveRequestId === null) {
      if (data.event !== undefined) {
        if (!data.event.trim()) throw new UserError('Event is required')
        updates.event = data.event.trim()
      }
      if (data.eventDate !== undefined) {
        const eventDate = new Date(data.eventDate)
        if (!data.eventDate.trim() || Number.isNaN(eventDate.getTime())) {
          throw new UserError('Event date is required')
        }
        updates.eventDate = eventDate
      }
    }

    if (Object.keys(updates).length > 0) {
      updates.updatedAt = new Date()
      await database
        .update(album)
        .set(updates)
        .where(eq(album.id, data.albumId))
      await invalidatePublicAlbumList()
    }

    const detailParts: string[] = []
    if (data.title !== undefined && data.title.trim() !== row.title) {
      detailParts.push(`Title: ${row.title} → ${data.title.trim()}`)
    }
    if (
      data.description !== undefined &&
      data.description !== row.description
    ) {
      detailParts.push('Description updated')
    }
    if (nextRequestId !== undefined) {
      detailParts.push(
        nextRequestId === null
          ? `Unlinked from Request #${row.requestId}`
          : `Linked to Request #${nextRequestId}`
      )
    }
    if (
      effectiveRequestId === null &&
      data.event !== undefined &&
      data.event.trim() !== row.event
    ) {
      detailParts.push(`Event: ${row.event} → ${data.event.trim()}`)
    }
    if (effectiveRequestId === null && data.eventDate !== undefined) {
      detailParts.push('Event date updated')
    }

    if (currentUser && detailParts.length > 0) {
      const { logAlbumActivityByUser } = await import('@/lib/telegram/logging')
      await logAlbumActivityByUser(currentUser.id, {
        albumId: data.albumId,
        albumTitle: data.title?.trim() || row.title,
        action: 'updated',
        details: detailParts,
      })
    }

    return { success: true }
  })

export const deleteAlbumFn = createServerFn({ method: 'POST' })
  .validator(AlbumIdSchema)
  .handler(async ({ data }) => {
    const { removeAlbum } = await import('./remove')
    const { getGoogleAccessToken } =
      await import('@/lib/google/google-calendar-auth')

    const {
      database,
      row,
      user: currentUser,
    } = await albumContext(data.albumId, ['owner', 'manager'])

    const accessToken = await getGoogleAccessToken()
    await removeAlbum(database, row, accessToken)

    if (currentUser) {
      const { logAlbumActivityByUser } = await import('@/lib/telegram/logging')
      await logAlbumActivityByUser(currentUser.id, {
        albumId: data.albumId,
        albumTitle: row.title,
        action: 'deleted',
      })
    }

    return { success: true }
  })

export const claimEditAccessFn = createServerFn({ method: 'POST' })
  .validator(ClaimEditAccessSchema)
  .handler(async ({ data }) => {
    const { getRequestHeaders } = await import('@tanstack/react-start/server')
    const { env } = await import('cloudflare:workers')
    const { db } = await import('@/db')
    const { albumMember, user } = await import('@/db/schema')
    const { eq, sql } = await import('drizzle-orm')
    const { getSessionUser, invalidatePublicAlbumList } =
      await import('./server')
    const { newId } = await import('./ids')

    const headers = getRequestHeaders()
    const currentUser = await getSessionUser(headers)
    if (!currentUser) throw new UserError('Unauthorized')

    const database = db(env.meriksirat_d1 as D1Database)
    const row = await loadAlbum(database, data.albumId)

    if (row.editShareToken !== data.token) {
      throw new UserError('Invalid share link')
    }

    if (row.ownerUserId !== currentUser.id) {
      await database
        .insert(albumMember)
        .values({
          id: newId(12),
          albumId: row.id,
          userId: currentUser.id,
          coAuthorApproved: false,
        })
        .onConflictDoNothing()

      await database
        .update(user)
        .set({ albumCount: sql`${user.albumCount} + 1` })
        .where(eq(user.id, currentUser.id))

      await invalidatePublicAlbumList()

      const { logAlbumActivityByUser } = await import('@/lib/telegram/logging')
      await logAlbumActivityByUser(currentUser.id, {
        albumId: row.id,
        albumTitle: row.title,
        action: 'member_added',
      })
    }

    return { success: true, access: 'editor' }
  })

export const rotateEditTokenFn = createServerFn({ method: 'POST' })
  .validator(AlbumIdSchema)
  .handler(async ({ data }) => {
    const { album } = await import('@/db/schema')
    const { eq } = await import('drizzle-orm')
    const { newShareToken } = await import('./ids')

    const {
      database,
      row,
      user: currentUser,
    } = await albumContext(data.albumId, ['owner', 'manager'])

    // A fresh token invalidates every previously shared edit link.
    const editShareToken = newShareToken()
    await database
      .update(album)
      .set({ editShareToken, updatedAt: new Date() })
      .where(eq(album.id, data.albumId))

    if (currentUser) {
      const { logAlbumActivityByUser } = await import('@/lib/telegram/logging')
      await logAlbumActivityByUser(currentUser.id, {
        albumId: data.albumId,
        albumTitle: row.title,
        action: 'token_rotated',
      })
    }

    return { success: true, editShareToken }
  })

export const createUploadSessionsFn = createServerFn({ method: 'POST' })
  .validator(CreateUploadSessionsSchema)
  .handler(async ({ data }): Promise<UploadSessionResult[]> => {
    const { getGoogleAccessToken } =
      await import('@/lib/google/google-calendar-auth')
    const { getDriveFolderState } = await import('@/lib/google/google-drive')
    const { startBufferUploads } = await import('@/lib/buffer/server')
    const { listedFilesOfSizes } = await import('./listing-store')

    const { database, row, headers } = await albumContext(data.albumId, [
      'owner',
      'editor',
      'manager',
    ])

    const accessToken = await getGoogleAccessToken()

    // Uploads are blocked while the folder is in the bin or permanently
    // deleted, so photos never silently land in an unreachable folder.
    const folderState = await getDriveFolderState(
      accessToken,
      row.driveFolderId
    )
    if (folderState === 'trashed') {
      throw new UserError(
        'The album folder is in the Google Drive bin, so uploads are paused.'
      )
    }
    if (folderState === 'missing') {
      throw new UserError(
        'The album folder was deleted from Google Drive, so uploads are paused.'
      )
    }

    const listed = await listedFilesOfSizes(database, row.id, [
      ...new Set(data.files.map((file) => file.size)),
    ])
    const checks = data.files.map((file) =>
      planDuplicateCheck(file.size, file.md5, listed)
    )
    const fresh = data.files.filter((_, i) => checks[i].kind === 'unique')
    const started =
      fresh.length > 0
        ? await startBufferUploads(
            database,
            row,
            fresh.map((file) => ({
              name: file.fileName,
              mimeType: file.mimeType,
              bytes: file.size,
            })),
            headers.get('origin') ?? undefined
          )
        : []

    let next = 0
    return checks.map((check): UploadSessionResult => {
      if (check.kind !== 'unique') return { kind: check.kind }
      const result = started[next++]
      return 'uploadUrl' in result
        ? { kind: 'session', uploadUrl: result.uploadUrl }
        : { kind: 'failed', message: result.error }
    })
  })

export const confirmPhotoUploadsFn = createServerFn({ method: 'POST' })
  .validator(ConfirmPhotoUploadsSchema)
  .handler(async ({ data }): Promise<UploadConfirmResult[]> => {
    const { database, row } = await albumContext(data.albumId, [
      'owner',
      'editor',
      'manager',
    ])

    const { confirmBufferUploads } = await import('@/lib/buffer/server')
    const results = await confirmBufferUploads(database, row, data.fileIds)
    return results.map((result) =>
      'error' in result
        ? { kind: 'failed', message: result.error }
        : { kind: 'confirmed' }
    )
  })

export const deletePhotoFn = createServerFn({ method: 'POST' })
  .validator(DeletePhotoSchema)
  .handler(async ({ data }) => {
    const { album, favorite, flamekeeper } = await import('@/db/schema')
    const { and, eq, sql } = await import('drizzle-orm')
    const { removeListedFile } = await import('./listing-store')
    const { deleteDriveFile } = await import('@/lib/google/google-drive')
    const { findAlbumFile, withListingOwnerToken } =
      await import('./listing-server')

    const {
      database,
      row,
      user: currentUser,
    } = await albumContext(data.albumId, ['owner', 'editor', 'manager'])

    // Only a file this album's own folders list can be deleted, and only with
    // the token of whoever the listing says owns it.
    const listed = await findAlbumFile(database, row, data.fileId)
    if (!listed) throw new UserError('Photo not found in this album')
    const bytes = Number(listed.file.size ?? 0) || 0

    await withListingOwnerToken(database, listed.owner, (token) =>
      deleteDriveFile(token, data.fileId)
    )
    if (listed.owner.kind !== 'master') {
      const { adjustExpectedByKey } = await import('@/lib/buffer/server')
      await adjustExpectedByKey(database, listed.volumeKey, -1, -bytes)
    }
    if (listed.owner.kind === 'flamekeeper') {
      await database
        .update(flamekeeper)
        .set({
          usedBytes: sql`MAX(${flamekeeper.usedBytes} - ${bytes}, 0)`,
          driveUsageBytes: sql`MAX(${flamekeeper.driveUsageBytes} - ${bytes}, 0)`,
        })
        .where(eq(flamekeeper.userId, listed.owner.userId))
      const { syncKeepingStates } = await import('@/lib/pool/server')
      await syncKeepingStates(database, [listed.owner.userId])
    }
    await database.batch([
      database
        .update(album)
        .set({
          photoCount: sql`MAX(${album.photoCount} - 1, 0)`,
          photoBytes: sql`MAX(${album.photoBytes} - ${bytes}, 0)`,
          favoriteCount: sql`MAX(${album.favoriteCount} - (SELECT COUNT(*) FROM ${favorite} WHERE ${favorite.albumId} = ${row.id} AND ${favorite.driveFileId} = ${data.fileId}), 0)`,
        })
        .where(eq(album.id, row.id)),
      database
        .delete(favorite)
        .where(
          and(
            eq(favorite.albumId, row.id),
            eq(favorite.driveFileId, data.fileId)
          )
        ),
    ])
    await removeListedFile(database, row.id, data.fileId)

    if (row.coverFileId === data.fileId) {
      await database
        .update(album)
        .set({ coverFileId: null, updatedAt: new Date() })
        .where(eq(album.id, data.albumId))
    }

    if (currentUser) {
      const { logAlbumActivityByUser } = await import('@/lib/telegram/logging')
      await logAlbumActivityByUser(currentUser.id, {
        albumId: data.albumId,
        albumTitle: row.title,
        action: 'photo_deleted',
      })
    }

    return { success: true }
  })

export const setCoverPhotoFn = createServerFn({ method: 'POST' })
  .validator(SetCoverPhotoSchema)
  .handler(async ({ data }) => {
    const { album } = await import('@/db/schema')
    const { eq } = await import('drizzle-orm')
    const { invalidatePublicAlbumList } = await import('./server')
    const { findAlbumFile } = await import('./listing-server')

    const { database, row } = await albumContext(data.albumId, [
      'owner',
      'editor',
      'manager',
    ])

    if (!(await findAlbumFile(database, row, data.fileId))) {
      throw new UserError('Photo not found in this album')
    }

    await database
      .update(album)
      .set({ coverFileId: data.fileId, updatedAt: new Date() })
      .where(eq(album.id, data.albumId))
    await invalidatePublicAlbumList()

    return { success: true }
  })

export const removeMemberFn = createServerFn({ method: 'POST' })
  .validator(RemoveMemberSchema)
  .handler(async ({ data }) => {
    const { getRequestHeaders } = await import('@tanstack/react-start/server')
    const { env } = await import('cloudflare:workers')
    const { db } = await import('@/db')
    const { albumMember, user } = await import('@/db/schema')
    const { and, eq, sql } = await import('drizzle-orm')
    const { resolveAlbumAccess, invalidatePublicAlbumList } =
      await import('./server')

    const headers = getRequestHeaders()
    const database = db(env.meriksirat_d1 as D1Database)

    const row = await loadAlbum(database, data.albumId)
    const { user: currentUser, access } = await resolveAlbumAccess(headers, row)

    // Owner/manager may remove anyone; a co-author may only remove themselves.
    const isSelfRemoval =
      access === 'editor' && !!currentUser && data.userId === currentUser.id
    if (access !== 'owner' && access !== 'manager' && !isSelfRemoval) {
      throw new UserError('Insufficient permissions')
    }

    const removedUser = await database
      .select({
        firstName: user.firstName,
        lastName: user.lastName,
        name: user.name,
        telegramUsername: user.telegramUsername,
      })
      .from(user)
      .where(eq(user.id, data.userId))
      .get()

    await database
      .delete(albumMember)
      .where(
        and(
          eq(albumMember.albumId, data.albumId),
          eq(albumMember.userId, data.userId)
        )
      )

    await database
      .update(user)
      .set({ albumCount: sql`MAX(${user.albumCount} - 1, 0)` })
      .where(eq(user.id, data.userId))
    await invalidatePublicAlbumList()

    if (currentUser) {
      const [{ logAlbumActivityByUser }, { formatUserDisplayName }] =
        await Promise.all([
          import('@/lib/telegram/logging'),
          import('@/lib/utils'),
        ])
      await logAlbumActivityByUser(currentUser.id, {
        albumId: data.albumId,
        albumTitle: row.title,
        action: 'member_removed',
        details: removedUser
          ? [
              `👤 Removed: ${formatUserDisplayName({
                firstName: removedUser.firstName ?? undefined,
                lastName: removedUser.lastName ?? undefined,
                name: removedUser.name ?? undefined,
                telegramUsername: removedUser.telegramUsername ?? undefined,
              })}`,
            ]
          : undefined,
      })
    }

    return { success: true }
  })
