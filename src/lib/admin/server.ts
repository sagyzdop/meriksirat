import { env } from 'cloudflare:workers'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { resolveSession } from '@/lib/auth/resolve-session'
import { db } from '@/db'
import { user } from '@/db/schema'
import { eq } from 'drizzle-orm'
import type { AdminUser } from './types'
import { UserError } from '@/lib/user-error'
import { hasPermission, type Permission } from '@/lib/roles/permissions'
import { loadPermissions } from '@/lib/roles/server'

/**
 * Centralized admin permission checking function
 * Validates user session and role permissions for admin operations
 * Logs unauthorized access attempts for security auditing
 */
export async function checkAdminPermission(
  headers: Headers,
  requiredPermissions: (Permission | 'admin' | 'manager')[]
): Promise<AdminUser> {
  const session = await resolveSession(headers)

  if (!session?.user) {
    console.warn('Unauthorized admin access attempt: No session')
    throw new UserError('Unauthorized: No session')
  }

  const database = db(env.meriksirat_d1 as D1Database)
  const userData = (await database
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
    .get()) as Omit<AdminUser, 'permissions'> | undefined

  if (!userData) {
    console.warn(
      `Unauthorized admin access attempt: User ${session.user.id} not found in database`
    )
    throw new UserError('Unauthorized: User not found')
  }

  const permissions = await loadPermissions(database, userData.id)
  const allowed =
    userData.role === 'admin' ||
    requiredPermissions.some((permission) =>
      permission === 'manager'
        ? userData.role === 'manager'
        : permission !== 'admin' &&
          hasPermission({ ...userData, permissions }, permission)
    )

  if (!allowed) {
    // Log unauthorized access attempt for security auditing
    console.warn(
      `Unauthorized admin access attempt by user ${userData.id} (${userData.email}) with role ${userData.role}. Required roles: ${requiredPermissions.join(', ')}`
    )
    throw new UserError('Insufficient permissions')
  }

  return { ...userData, permissions }
}

export async function adminContext(
  requiredPermissions: (Permission | 'admin' | 'manager')[]
) {
  const headers = getRequestHeaders()
  const admin = await checkAdminPermission(headers, requiredPermissions)
  return {
    admin,
    headers,
    database: db(env.meriksirat_d1 as D1Database),
  }
}
