import { createServerFn } from '@tanstack/react-start'
import {
  CreateRoleSchema,
  UpdateRoleSchema,
  DeleteRoleSchema,
  SetUserRolesSchema,
  type RoleWithCount,
} from './types'
import { normalizePermissions, PERMISSION_MAP } from './permissions'
import { UserError } from '@/lib/user-error'

export const getRolesFn = createServerFn({ method: 'GET' }).handler(
  async (): Promise<RoleWithCount[]> => {
    const { adminContext } = await import('@/lib/admin/server')
    const { role, userRole } = await import('@/db/schema')
    const { asc, eq, sql } = await import('drizzle-orm')

    const { database } = await adminContext(['canManageMembers'])

    const rows = await database
      .select({
        id: role.id,
        name: role.name,
        permissions: role.permissions,
        createdAt: role.createdAt,
        updatedAt: role.updatedAt,
        memberCount: sql<number>`count(${userRole.userId})`,
      })
      .from(role)
      .leftJoin(userRole, eq(role.id, userRole.roleId))
      .groupBy(role.id)
      .orderBy(asc(role.name))
      .all()

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      permissions: normalizePermissions(row.permissions),
      memberCount: Number(row.memberCount ?? 0),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }))
  }
)

export const createRoleFn = createServerFn({ method: 'POST' })
  .validator(CreateRoleSchema)
  .handler(async ({ data }) => {
    const { adminContext } = await import('@/lib/admin/server')
    const { role } = await import('@/db/schema')
    const { sql } = await import('drizzle-orm')
    const { logChannelNotice } = await import('@/lib/telegram/logging')
    const { formatUserDisplayName } = await import('@/lib/utils')

    const { admin, database } = await adminContext('admin')

    const name = data.name.trim()
    const permissions = normalizePermissions(data.permissions)

    const existing = await database
      .select({ id: role.id })
      .from(role)
      .where(sql`lower(${role.name}) = lower(${name})`)
      .get()

    if (existing) {
      throw new UserError('A role with this name already exists')
    }

    const inserted = await database
      .insert(role)
      .values({ name, permissions })
      .returning({ id: role.id })

    const actor = formatUserDisplayName(admin)
    const permSummary =
      permissions.length > 0
        ? permissions.map((p) => PERMISSION_MAP[p].label).join(', ')
        : 'no permissions'
    await logChannelNotice(
      `🛡 Role created by ${actor}: ${name} (${permSummary})`
    )

    return { roleId: inserted[0]?.id }
  })

export const updateRoleFn = createServerFn({ method: 'POST' })
  .validator(UpdateRoleSchema)
  .handler(async ({ data }) => {
    const { adminContext } = await import('@/lib/admin/server')
    const { role } = await import('@/db/schema')
    const { eq, sql } = await import('drizzle-orm')
    const { logChannelNotice } = await import('@/lib/telegram/logging')
    const { formatUserDisplayName } = await import('@/lib/utils')

    const { admin, database } = await adminContext('admin')

    const existing = await database
      .select({
        id: role.id,
        name: role.name,
        permissions: role.permissions,
      })
      .from(role)
      .where(eq(role.id, data.roleId))
      .get()

    if (!existing) {
      throw new UserError('Role not found')
    }

    const name = data.name.trim()
    const permissions = normalizePermissions(data.permissions)

    const nameConflict = await database
      .select({ id: role.id })
      .from(role)
      .where(sql`lower(${role.name}) = lower(${name})`)
      .get()

    if (nameConflict && nameConflict.id !== data.roleId) {
      throw new UserError('A role with this name already exists')
    }

    await database
      .update(role)
      .set({ name, permissions })
      .where(eq(role.id, data.roleId))

    const actor = formatUserDisplayName(admin)
    const renamePart =
      existing.name !== name ? `${existing.name} → ${name}` : name
    const permSummary =
      permissions.length > 0
        ? permissions.map((p) => PERMISSION_MAP[p].label).join(', ')
        : 'no permissions'
    await logChannelNotice(
      `🛡 Role updated by ${actor}: ${renamePart} (${permSummary})`
    )

    return { success: true }
  })

export const deleteRoleFn = createServerFn({ method: 'POST' })
  .validator(DeleteRoleSchema)
  .handler(async ({ data }) => {
    const { adminContext } = await import('@/lib/admin/server')
    const { role } = await import('@/db/schema')
    const { eq } = await import('drizzle-orm')
    const { logChannelNotice } = await import('@/lib/telegram/logging')
    const { formatUserDisplayName } = await import('@/lib/utils')

    const { admin, database } = await adminContext('admin')

    const existing = await database
      .select({ id: role.id, name: role.name })
      .from(role)
      .where(eq(role.id, data.roleId))
      .get()

    if (!existing) {
      throw new UserError('Role not found')
    }

    await database.delete(role).where(eq(role.id, data.roleId))

    const actor = formatUserDisplayName(admin)
    await logChannelNotice(`🗑 Role deleted by ${actor}: ${existing.name}`)

    return { success: true }
  })

export const setUserRolesFn = createServerFn({ method: 'POST' })
  .validator(SetUserRolesSchema)
  .handler(async ({ data }) => {
    const { adminContext } = await import('@/lib/admin/server')
    const { role, user, userRole } = await import('@/db/schema')
    const { eq, inArray } = await import('drizzle-orm')
    const { getAccessRules } = await import('@/lib/access/access-rules')
    const { logChannelNotice } = await import('@/lib/telegram/logging')
    const { formatUserDisplayName } = await import('@/lib/utils')

    const { admin, database } = await adminContext('admin')

    const target = await database
      .select({
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        name: user.name,
        telegramUsername: user.telegramUsername,
        role: user.role,
        isMember: user.isMember,
      })
      .from(user)
      .where(eq(user.id, data.userId))
      .get()

    if (!target) {
      throw new UserError('User not found')
    }

    const uniqueRoleIds = Array.from(new Set(data.roleIds))
    if (uniqueRoleIds.length > 0 && !getAccessRules(target).canHoldStaffRole) {
      throw new UserError('Only club members can be assigned roles.')
    }

    const validRoles =
      uniqueRoleIds.length > 0
        ? await database
            .select({ id: role.id, name: role.name })
            .from(role)
            .where(inArray(role.id, uniqueRoleIds))
            .all()
        : []

    if (validRoles.length !== uniqueRoleIds.length) {
      throw new UserError('One or more selected roles no longer exist')
    }

    await database.delete(userRole).where(eq(userRole.userId, data.userId))

    if (validRoles.length > 0) {
      await database.insert(userRole).values(
        validRoles.map((r) => ({
          userId: data.userId,
          roleId: r.id,
        }))
      )
    }

    const actor = formatUserDisplayName(admin)
    const targetName = formatUserDisplayName(target)
    const roleList =
      validRoles.length > 0
        ? validRoles
            .map((r) => r.name)
            .sort()
            .join(', ')
        : 'none'
    await logChannelNotice(
      `🛡 Roles updated by ${actor} for ${targetName}: ${roleList}`
    )

    return {
      roles: validRoles.sort((a, b) => a.name.localeCompare(b.name)),
    }
  })
