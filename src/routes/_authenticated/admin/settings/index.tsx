import { createFileRoute, redirect } from '@tanstack/react-router'
import { firstSettingsPath } from '@/lib/roles'
import { UserError } from '@/lib/user-error'

export const Route = createFileRoute('/_authenticated/admin/settings/')({
  beforeLoad: ({ context }) => {
    const target = firstSettingsPath(context.adminUser)
    if (!target) {
      throw new UserError('Page not found')
    }
    throw redirect({ to: target, replace: true })
  },
})
