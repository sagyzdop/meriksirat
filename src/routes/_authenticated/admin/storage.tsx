import { createFileRoute, redirect } from '@tanstack/react-router'
import { hasPermission } from '@/lib/roles'
import { UserError } from '@/lib/user-error'

export const Route = createFileRoute('/_authenticated/admin/storage')({
  beforeLoad: ({ context }) => {
    if (!hasPermission(context.adminUser, 'canManageStorage')) {
      throw new UserError('Page not found')
    }
    throw redirect({ to: '/admin/dashboard/storage', replace: true })
  },
})
