import { z } from 'zod'
import type {
  AssignedRole,
  Permission,
  SystemRole,
} from '@/lib/roles/permissions'

// Admin user interface
export interface AdminUser {
  id: string
  name: string
  email: string
  role: SystemRole
  roles: AssignedRole[]
  permissions: Permission[]
  clearanceLevel: number
  status: string
  firstName: string | null
  lastName: string | null
  telegramUsername: string | null
  createdAt: Date
  updatedAt: Date
}

// Category management schemas
export const CreateCategorySchema = z.object({
  name: z.string().min(1, 'Category name is required'),
  description: z.string().optional(),
  sortOrder: z.number().default(0),
})

export const UpdateCategorySchema = CreateCategorySchema.extend({
  categoryId: z.number(),
})

export const DeleteCategorySchema = z.object({
  categoryId: z.number(),
})

export const UpdateCategorySortOrderSchema = z.object({
  categoryUpdates: z.array(
    z.object({
      id: z.number(),
      sortOrder: z.number(),
    })
  ),
})
