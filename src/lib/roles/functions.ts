import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { PERMISSIONS } from './permissions'
import { UserError } from '@/lib/user-error'

const RoleSchema = z.object({
  name: z.string().trim().min(1).max(80),
  permissions: z.array(z.enum(PERMISSIONS)).max(PERMISSIONS.length),
})
const RoleIdSchema = z.object({ roleId: z.string().min(1) })
const MemberSchema = z.object({ userId: z.string().min(1) })

export const getRolesFn = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { adminContext } = await import('@/lib/admin/server')
    const { role } = await import('@/db/schema')
    const { asc } = await import('drizzle-orm')
    const { database } = await adminContext(['admin'])
    return database.select().from(role).orderBy(asc(role.name)).all()
  }
)

export const createRoleFn = createServerFn({ method: 'POST' })
  .validator(RoleSchema)
  .handler(async ({ data }) => {
    const { adminContext } = await import('@/lib/admin/server')
    const { role } = await import('@/db/schema')
    const { database } = await adminContext(['admin'])
    const [created] = await database
      .insert(role)
      .values({
        id: crypto.randomUUID(),
        name: data.name,
        permissions: [...new Set(data.permissions)],
      })
      .returning()
    return created
  })

export const updateRoleFn = createServerFn({ method: 'POST' })
  .validator(RoleSchema.extend(RoleIdSchema.shape))
  .handler(async ({ data }) => {
    const { adminContext } = await import('@/lib/admin/server')
    const { role } = await import('@/db/schema')
    const { eq } = await import('drizzle-orm')
    const { database } = await adminContext(['admin'])
    const existing = await database
      .select()
      .from(role)
      .where(eq(role.id, data.roleId))
      .get()
    if (!existing) throw new UserError('Role not found')
    await database
      .update(role)
      .set({ name: data.name, permissions: [...new Set(data.permissions)] })
      .where(eq(role.id, data.roleId))
    return { success: true }
  })

export const deleteRoleFn = createServerFn({ method: 'POST' })
  .validator(RoleIdSchema)
  .handler(async ({ data }) => {
    const { adminContext } = await import('@/lib/admin/server')
    const { role } = await import('@/db/schema')
    const { eq } = await import('drizzle-orm')
    const { database } = await adminContext(['admin'])
    const existing = await database
      .select()
      .from(role)
      .where(eq(role.id, data.roleId))
      .get()
    if (!existing) throw new UserError('Role not found')
    await database.delete(role).where(eq(role.id, data.roleId))
    return { success: true }
  })

export const getMemberRolesFn = createServerFn({ method: 'GET' })
  .validator(MemberSchema)
  .handler(async ({ data }) => {
    const { adminContext } = await import('@/lib/admin/server')
    const { role, userRole } = await import('@/db/schema')
    const { eq } = await import('drizzle-orm')
    const { database } = await adminContext(['admin'])
    return database
      .select({ id: role.id, name: role.name, permissions: role.permissions })
      .from(userRole)
      .innerJoin(role, eq(userRole.roleId, role.id))
      .where(eq(userRole.userId, data.userId))
      .all()
  })

export const setMemberRoleFn = createServerFn({ method: 'POST' })
  .validator(
    MemberSchema.extend({ ...RoleIdSchema.shape, assigned: z.boolean() })
  )
  .handler(async ({ data }) => {
    const { adminContext } = await import('@/lib/admin/server')
    const { role, user, userRole } = await import('@/db/schema')
    const { and, eq } = await import('drizzle-orm')
    const { database } = await adminContext(['admin'])
    const member = await database
      .select({ isMember: user.isMember })
      .from(user)
      .where(eq(user.id, data.userId))
      .get()
    const grant = await database
      .select()
      .from(role)
      .where(eq(role.id, data.roleId))
      .get()
    if (!member?.isMember || !grant)
      throw new UserError('Member or role not found')
    if (data.assigned)
      await database
        .insert(userRole)
        .values({ userId: data.userId, roleId: data.roleId })
        .onConflictDoNothing()
    else
      await database
        .delete(userRole)
        .where(
          and(
            eq(userRole.userId, data.userId),
            eq(userRole.roleId, data.roleId)
          )
        )
    return { success: true }
  })
