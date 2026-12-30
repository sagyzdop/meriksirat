import { createFileRoute, redirect } from '@tanstack/react-router'
import { firstDashboardPath } from '@/lib/roles'
import { UserError } from '@/lib/user-error'

export const Route = createFileRoute('/_authenticated/admin/dashboard/')({
  beforeLoad: ({ context }) => {
    const target = firstDashboardPath(context.adminUser)
    if (!target) {
      throw new UserError('Page not found')
    }
    throw redirect({ to: target, replace: true })
  },
})
