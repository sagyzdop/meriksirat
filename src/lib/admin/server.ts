import { env } from 'cloudflare:workers'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { resolveSession } from '@/lib/auth/resolve-session'
import { db } from '@/db'
import { user } from '@/db/schema'
import { eq } from 'drizzle-orm'
import type { AdminUser } from './types'
import { UserError } from '@/lib/user-error'
import {
  canAccessAdmin,
  hasAnyPermission,
  hasPermission,
  isAdmin,
  type Permission,
} from '@/lib/roles/permissions'
import { loadUserRolesAndPermissions } from '@/lib/roles/server'

export type AdminRequirement =
  'admin' | 'any-admin' | Permission | readonly Permission[]

function requirementSatisfied(
  adminUser: AdminUser,
  requirement: AdminRequirement
): boolean {
  if (requirement === 'admin') return isAdmin(adminUser)
  if (requirement === 'any-admin') return canAccessAdmin(adminUser)
  if (typeof requirement === 'string') {
    return hasPermission(adminUser, requirement)
  }
  return hasAnyPermission(adminUser, requirement)
}

function formatRequirement(requirement: AdminRequirement): string {
  return typeof requirement === 'string' ? requirement : requirement.join(', ')
}

export async function checkAdminPermission(
  headers: Headers,
  requirement: AdminRequirement
): Promise<AdminUser> {
  const session = await resolveSession(headers)

  if (!session?.user) {
    console.warn('Unauthorized admin access attempt: No session')
    throw new UserError('Unauthorized: No session')
  }

  const database = db(env.meriksirat_d1 as D1Database)
  const row = await database
    .select({
      id: user.id,
      email: user.email,
      role: user.role,
      clearanceLevel: user.clearanceLevel,
      status: user.status,
      firstName: user.firstName,
      lastName: user.lastName,
      name: user.name,
      telegramUsername: user.telegramUsername,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    })
    .from(user)
    .where(eq(user.id, session.user.id))
    .get()

  if (!row) {
    console.warn(
      `Unauthorized admin access attempt: User ${session.user.id} not found in database`
    )
    throw new UserError('Unauthorized: User not found')
  }

  const { roles, permissions } = await loadUserRolesAndPermissions(
    database,
    row.id
  )

  const adminUser: AdminUser = {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role === 'admin' ? 'admin' : 'user',
    roles,
    permissions,
    clearanceLevel: row.clearanceLevel ?? 1,
    status: row.status ?? 'Active',
    firstName: row.firstName,
    lastName: row.lastName,
    telegramUsername: row.telegramUsername,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }

  if (!requirementSatisfied(adminUser, requirement)) {
    console.warn(
      `Unauthorized admin access attempt by user ${adminUser.id} (${adminUser.email}) with role ${adminUser.role}. Required: ${formatRequirement(requirement)}`
    )
    throw new UserError('Insufficient permissions')
  }

  return adminUser
}

export async function adminContext(requirement: AdminRequirement) {
  const headers = getRequestHeaders()
  const admin = await checkAdminPermission(headers, requirement)
  return {
    admin,
    headers,
    database: db(env.meriksirat_d1 as D1Database),
  }
}
