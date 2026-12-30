import {
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm'
import type { db as createDb } from '@/db'
import { role, user, userRole } from '@/db/schema'
import {
  effectivePermissions,
  normalizePermissions,
  type AssignedRole,
  type Permission,
} from './permissions'

type Database = ReturnType<typeof createDb>

const D1_IN_CHUNK_SIZE = 80

export async function loadUserRolesAndPermissions(
  database: Database,
  userId: string
): Promise<{ roles: AssignedRole[]; permissions: Permission[] }> {
  const rows = await database
    .select({
      id: role.id,
      name: role.name,
      permissions: role.permissions,
    })
    .from(userRole)
    .innerJoin(role, eq(userRole.roleId, role.id))
    .where(eq(userRole.userId, userId))
    .orderBy(asc(role.name))
    .all()

  return {
    roles: rows.map((row) => ({ id: row.id, name: row.name })),
    permissions: effectivePermissions(rows.map((row) => row.permissions)),
  }
}

export async function loadRolesForUsers(
  database: Database,
  userIds: readonly string[]
): Promise<Map<string, AssignedRole[]>> {
  const map = new Map<string, AssignedRole[]>()
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)))
  if (uniqueIds.length === 0) return map

  for (let i = 0; i < uniqueIds.length; i += D1_IN_CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + D1_IN_CHUNK_SIZE)
    const rows = await database
      .select({
        userId: userRole.userId,
        id: role.id,
        name: role.name,
      })
      .from(userRole)
      .innerJoin(role, eq(userRole.roleId, role.id))
      .where(inArray(userRole.userId, chunk))
      .orderBy(asc(role.name))
      .all()

    for (const row of rows) {
      const list = map.get(row.userId) ?? []
      list.push({ id: row.id, name: row.name })
      map.set(row.userId, list)
    }
  }

  return map
}

export async function findUsersWithPermission(
  database: Database,
  permission: Permission
): Promise<Array<{ id: string; telegramChatId: string | null }>> {
  const [admins, allRoles] = await Promise.all([
    database
      .select({
        id: user.id,
        telegramChatId: user.telegramChatId,
      })
      .from(user)
      .where(
        and(
          eq(user.role, 'admin'),
          eq(user.status, 'Active'),
          isNull(user.bannedAt),
          isNotNull(user.telegramChatId)
        )
      )
      .all(),
    database
      .select({
        id: role.id,
        permissions: role.permissions,
      })
      .from(role)
      .all(),
  ])

  const matchingRoleIds = allRoles
    .filter((row) => normalizePermissions(row.permissions).includes(permission))
    .map((row) => row.id)

  const byId = new Map<string, { id: string; telegramChatId: string | null }>()
  for (const admin of admins) {
    byId.set(admin.id, admin)
  }

  if (matchingRoleIds.length > 0) {
    const holders = await database
      .select({
        id: user.id,
        telegramChatId: user.telegramChatId,
      })
      .from(userRole)
      .innerJoin(user, eq(userRole.userId, user.id))
      .where(
        and(
          inArray(userRole.roleId, matchingRoleIds),
          eq(user.status, 'Active'),
          isNull(user.bannedAt),
          isNotNull(user.telegramChatId)
        )
      )
      .all()

    for (const holder of holders) {
      byId.set(holder.id, holder)
    }
  }

  return Array.from(byId.values())
}

export function buildRoleFilterCondition(
  roleFilters: readonly string[]
): SQL | undefined {
  const parts: SQL[] = []
  const roleIds: number[] = []

  for (const token of roleFilters) {
    if (token === 'admin') {
      parts.push(eq(user.role, 'admin'))
    } else if (token === 'member' || token === 'user') {
      parts.push(
        and(
          ne(user.role, 'admin'),
          sql`not exists (select 1 from ${userRole} where ${userRole.userId} = ${user.id})`
        )!
      )
    } else if (token.startsWith('role:')) {
      const id = Number(token.slice('role:'.length))
      if (Number.isInteger(id) && id > 0) {
        roleIds.push(id)
      }
    }
  }

  if (roleIds.length > 0) {
    parts.push(
      sql`exists (select 1 from ${userRole} where ${userRole.userId} = ${user.id} and ${inArray(userRole.roleId, roleIds)})`
    )
  }

  if (parts.length === 0) return undefined
  return parts.length === 1 ? parts[0] : or(...parts)
}
