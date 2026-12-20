import { createServerFn } from '@tanstack/react-start'
import {
  AdminUserAlbumsFiltersSchema,
  ExportUsersFiltersSchema,
  MostActiveUsersFiltersSchema,
  ViolationsFiltersSchema,
} from '../dashboard-types'
import type {
  AdminUserExport,
  MostActiveUser,
  PaginatedAdminUserAlbumsResponse,
  PaginatedMostActiveUsersResponse,
  PaginatedViolationsResponse,
  ViolationRow,
  ViolationType,
} from '../dashboard-types'
import { buildPagination } from '@/lib/pagination'

export const getAdminMostActiveUsersFn = createServerFn({ method: 'GET' })
  .validator(MostActiveUsersFiltersSchema)
  .handler(async ({ data }): Promise<PaginatedMostActiveUsersResponse> => {
    const { adminContext } = await import('@/lib/admin/server')
    const { userSearch } = await import('@/lib/user/search')
    const { user } = await import('@/db/schema')
    const { and, eq, gt, asc, desc } = await import('drizzle-orm')
    const { countingAlbumAggregate } = await import('../album-stats-server')
    const { customDateRange } = await import('@/lib/semesters')
    const { toCalendarDateTime } = await import('@/lib/club-time')
    const { UserError } = await import('@/lib/user-error')
    const { database } = await adminContext(['canViewDashboard'])

    const day = (value: string) =>
      /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? value
        : toCalendarDateTime(value).slice(0, 10)
    const through = data.endDate
      ? day(data.endDate)
      : day(new Date().toISOString())
    let range
    try {
      range = customDateRange(
        data.startDate ? day(data.startDate) : through.slice(0, 7) + '-01',
        through
      )
    } catch {
      throw new UserError('Choose a valid date range')
    }
    const albumCountExpr = countingAlbumAggregate(range)
    const whereClause = and(
      eq(user.isMember, true),
      gt(albumCountExpr, 0),
      data.search ? userSearch(data.search) : undefined
    )
    const dir = data.sortOrder === 'desc' ? desc : asc
    const orderBy =
      data.sortBy === 'email'
        ? dir(user.email)
        : data.sortBy === 'createdAt'
          ? dir(user.createdAt)
          : data.sortBy === 'firstName'
            ? dir(user.firstName)
            : dir(albumCountExpr)

    const countRows = await database
      .select({ id: user.id })
      .from(user)
      .where(whereClause)
      .all()
    const rows = await database
      .select({
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        albumCount: albumCountExpr,
      })
      .from(user)
      .where(whereClause)
      .orderBy(orderBy, asc(user.id))
      .limit(data.limit)
      .offset((data.page - 1) * data.limit)
      .all()

    const users: MostActiveUser[] = rows.map((row) => ({
      ...row,
      albumCount: Number(row.albumCount ?? 0),
    }))
    const totalCount = countRows.length
    return {
      users,
      pagination: buildPagination(totalCount, data.page, data.limit),
    }
  })

export const getViolationsFn = createServerFn({ method: 'GET' })
  .validator(ViolationsFiltersSchema)
  .handler(async ({ data }): Promise<PaginatedViolationsResponse> => {
    const { adminContext } = await import('@/lib/admin/server')
    const { userSearch } = await import('@/lib/user/search')
    const { user } = await import('@/db/schema')
    const { and, or, gt, asc, desc, count } = await import('drizzle-orm')

    const { database } = await adminContext(['canViewMembers'])

    const conditions: import('drizzle-orm').SQL[] = [
      or(gt(user.cancelledInStartWindowCount, 0), gt(user.overdueCount, 0))!,
    ]

    if (data.search) {
      conditions.push(userSearch(data.search))
    }

    if (data.violationType?.length === 1) {
      if (data.violationType[0] === 'auto-cancelled') {
        conditions.push(gt(user.cancelledInStartWindowCount, 0))
      } else {
        conditions.push(gt(user.overdueCount, 0))
      }
    }

    const whereClause = and(...conditions)
    const offset = (data.page - 1) * data.limit
    const dir = data.sortOrder === 'desc' ? desc : asc
    const sortColumn = {
      firstName: user.firstName,
      email: user.email,
      role: user.role,
      status: user.status,
      cancelledInStartWindowCount: user.cancelledInStartWindowCount,
      overdueCount: user.overdueCount,
    }[data.sortBy]
    const orderBy = dir(sortColumn)

    const [totalResult, rows] = await Promise.all([
      database.select({ count: count() }).from(user).where(whereClause),
      database
        .select({
          id: user.id,
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          role: user.role,
          status: user.status,
          cancelledInStartWindowCount: user.cancelledInStartWindowCount,
          overdueCount: user.overdueCount,
        })
        .from(user)
        .where(whereClause)
        .orderBy(orderBy)
        .limit(data.limit)
        .offset(offset),
    ])

    const totalCount = totalResult[0]?.count || 0

    const users: ViolationRow[] = rows.map((row) => {
      const violationTypes: ViolationType[] = []
      if (row.cancelledInStartWindowCount > 0) {
        violationTypes.push('auto-cancelled')
      }
      if (row.overdueCount > 0) {
        violationTypes.push('overdue')
      }
      return { ...row, violationTypes }
    })

    return {
      users,
      pagination: buildPagination(totalCount, data.page, data.limit),
    }
  })

export const getAdminUserAlbumsFn = createServerFn({ method: 'GET' })
  .validator(AdminUserAlbumsFiltersSchema)
  .handler(async ({ data }): Promise<PaginatedAdminUserAlbumsResponse> => {
    const { adminContext } = await import('@/lib/admin/server')
    const { listAdminAlbums } = await import('@/lib/albums/admin-list')
    const { database } = await adminContext(['canViewMembers'])
    const { userId, ...filters } = data
    return listAdminAlbums(database, filters, userId)
  })

export const exportUsersFn = createServerFn({ method: 'GET' })
  .validator(ExportUsersFiltersSchema)
  .handler(async ({ data }): Promise<AdminUserExport[]> => {
    const { adminContext } = await import('@/lib/admin/server')
    const { userSearch } = await import('@/lib/user/search')
    const { user } = await import('@/db/schema')
    const { and, inArray } = await import('drizzle-orm')

    const { countingAlbumAggregate } = await import('../album-stats-server')
    const { database } = await adminContext(['canViewMembers'])

    const conditions: import('drizzle-orm').SQL[] = []
    if (data.role?.length) {
      conditions.push(inArray(user.role, data.role))
    }
    if (data.status?.length) {
      conditions.push(inArray(user.status, data.status))
    }
    if (data.clearanceLevel?.length) {
      conditions.push(inArray(user.clearanceLevel, data.clearanceLevel))
    }
    if (data.search) {
      conditions.push(userSearch(data.search))
    }
    const whereClause = conditions.length ? and(...conditions) : undefined

    const rows = await database
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        status: user.status,
        clearanceLevel: user.clearanceLevel,
        firstName: user.firstName,
        lastName: user.lastName,
        instagramUsername: user.instagramUsername,
        nuId: user.nuId,
        telegramUsername: user.telegramUsername,
        telegramChatId: user.telegramChatId,
        major: user.major,
        graduationDate: user.graduationDate,
        birthday: user.birthday,
        onboardingComplete: user.onboardingComplete,
        cancelledInStartWindowCount: user.cancelledInStartWindowCount,
        overdueCount: user.overdueCount,
        albumCount: countingAlbumAggregate(),
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      })
      .from(user)
      .where(whereClause)
      .orderBy(user.firstName)
      .all()

    const { classOfYear } = await import('@/lib/graduation-date')
    return rows.map(({ graduationDate, ...row }) => ({
      ...row,
      graduationYear: classOfYear(graduationDate),
      onboardingComplete: !!row.onboardingComplete,
      albumCount: Number(row.albumCount ?? 0),
    }))
  })
