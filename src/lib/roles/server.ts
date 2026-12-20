import { eq } from 'drizzle-orm'
import type { Database } from '@/db'
import { role, user, userRole } from '@/db/schema'
import { effectivePermissions, type Permission } from './permissions'

export async function loadPermissions(
  database: Database,
  userId: string
): Promise<Permission[]> {
  const member = await database
    .select({ role: user.role, isMember: user.isMember })
    .from(user)
    .where(eq(user.id, userId))
    .get()
  if (!member) return []
  if (member.role === 'admin') return effectivePermissions(member, [])
  if (!member.isMember) return effectivePermissions(member, [])
  const grants = await database
    .select({ permissions: role.permissions })
    .from(userRole)
    .innerJoin(role, eq(userRole.roleId, role.id))
    .where(eq(userRole.userId, userId))
    .all()
  return effectivePermissions(
    member,
    grants.map((grant) =>
      Array.isArray(grant.permissions) ? grant.permissions : []
    )
  )
}
