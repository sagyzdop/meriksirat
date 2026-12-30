import { createFileRoute } from '@tanstack/react-router'
import { Page } from '@/components/admin/settings/bookings'
import { hasPermission } from '@/lib/roles'
import { UserError } from '@/lib/user-error'

export const Route = createFileRoute('/_authenticated/admin/settings/bookings')(
  {
    beforeLoad: ({ context }) => {
      if (!hasPermission(context.adminUser, 'canManageSettings')) {
        throw new UserError('Page not found')
      }
    },
    component: Page,
  }
)
