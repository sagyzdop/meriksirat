import { z } from 'zod'
import { PermissionSchema, type Permission } from './permissions'

export interface RoleWithCount {
  id: number
  name: string
  permissions: Permission[]
  memberCount: number
  createdAt: Date
  updatedAt: Date
}

export const CreateRoleSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Role name is required')
    .max(60, 'Role name must be 60 characters or fewer'),
  permissions: z.array(PermissionSchema),
})

export const UpdateRoleSchema = CreateRoleSchema.extend({
  roleId: z.number().int().positive(),
})

export const DeleteRoleSchema = z.object({
  roleId: z.number().int().positive(),
})

export const SetUserRolesSchema = z.object({
  userId: z.string().min(1),
  roleIds: z.array(z.number().int().positive()),
})
