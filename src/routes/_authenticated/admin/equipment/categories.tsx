import { createFileRoute, useRouterState } from '@tanstack/react-router'
import { Page } from '@/components/admin/equipment/categories/index'
import { getCategoriesWithCountFn } from '@/lib/admin'
import { hasPermission } from '@/lib/roles'
import { UserError } from '@/lib/user-error'

export const Route = createFileRoute(
  '/_authenticated/admin/equipment/categories'
)({
  beforeLoad: ({ context }) => {
    if (!hasPermission(context.adminUser, 'canManageEquipment')) {
      throw new UserError('Page not found')
    }
  },
  component: RouteComponent,
  loader: async () => {
    try {
      const categories = await getCategoriesWithCountFn()
      return {
        categories: categories || [],
      }
    } catch (error) {
      console.error('Failed to load categories:', error)
      return {
        categories: [],
      }
    }
  },
})

function RouteComponent() {
  const { categories } = Route.useLoaderData()
  const isLoading = useRouterState({
    select: (state) => state.status === 'pending',
  })

  return <Page categories={categories} isLoading={isLoading} />
}
