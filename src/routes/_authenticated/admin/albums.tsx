import { Outlet, createFileRoute, useRouterState } from '@tanstack/react-router'
import { PageContainer } from '@/components/layout/page-container'
import { PageHeader } from '@/components/layout/page-header'
import { ExportAlbumsDialog } from '@/components/shared/export-albums-dialog'
import { hasAnyPermission, hasPermission } from '@/lib/roles'
import { UserError } from '@/lib/user-error'

export const Route = createFileRoute('/_authenticated/admin/albums')({
  beforeLoad: ({ context }) => {
    if (
      !hasAnyPermission(context.adminUser, [
        'canManageAlbums',
        'canManageStorage',
        'canReviewAlbums',
        'canApprovePublication',
      ])
    ) {
      throw new UserError('Page not found')
    }
  },
  component: RouteComponent,
})

function RouteComponent() {
  const { adminUser } = Route.useRouteContext()
  const canExport = hasPermission(adminUser, 'canManageAlbums')
  const isDetail = useRouterState({
    select: (state) =>
      state.matches.some(
        (match) => match.routeId === '/_authenticated/admin/albums/$albumId'
      ),
  })

  return (
    <PageContainer>
      {!isDetail && (
        <PageHeader
          title="Manage Albums"
          actions={canExport ? <ExportAlbumsDialog /> : undefined}
        />
      )}
      <Outlet />
    </PageContainer>
  )
}
