import { MemberAlbumStats } from './components/member-album-stats'
import { RoleManager } from '@/components/admin/members/components/role-management'
import {
  MemberAdminTabs,
  type MemberTab,
  type MemberTabAccess,
} from '@/components/shared/admin-tabs'
import { createUserColumns, UserField } from './components/user-columns'
import { UserDataTable } from './components/user-data-table'
import { PageContainer } from '@/components/layout/page-container'
import { PageHeader } from '@/components/layout/page-header'
import { ExportUsersDialog } from '@/components/shared/export-users-dialog'
import { updateUserAdminFn } from '@/lib/user'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { User } from '@/lib/user/types'
import type { ExportUsersFilters } from '@/lib/admin/dashboard-types'
import type { PaginationMeta } from '@/lib/pagination'
import { errorMessage } from '@/lib/utils'

interface Filters {
  role?: string[]
  status?: string[]
  clearanceLevel?: number[]
  search?: string
  page: number
  limit: number
  sortBy:
    | 'firstName'
    | 'lastName'
    | 'email'
    | 'role'
    | 'status'
    | 'clearanceLevel'
    | 'albumCount'
    | 'createdAt'
  sortOrder: 'asc' | 'desc'
}

interface PageProps {
  tab: MemberTab
  tabAccess: MemberTabAccess
  users: User[]
  pagination: PaginationMeta
  filters: Filters
  isLoading?: boolean
  canAssignElevatedRoles?: boolean
  canViewMembers?: boolean
  canExportMembers?: boolean
  canViewMemberStats?: boolean
  canManageRoles?: boolean
}

export function Page({
  tab,
  tabAccess,
  users,
  pagination,
  filters,
  isLoading = false,
  canAssignElevatedRoles = true,
  canViewMembers = true,
  canExportMembers = true,
  canViewMemberStats = false,
  canManageRoles = false,
}: PageProps) {
  const queryClient = useQueryClient()

  const description =
    pagination.totalCount > 0
      ? `Managing ${pagination.totalCount} member${pagination.totalCount === 1 ? '' : 's'}`
      : 'No members found'

  const handleUpdateField = async (
    userId: string,
    field: UserField,
    value: string
  ) => {
    try {
      const data =
        field === 'clearanceLevel'
          ? { clearanceLevel: parseInt(value) }
          : { [field]: value }

      await updateUserAdminFn({
        data: { userId, ...data },
      })
      await queryClient.invalidateQueries({ queryKey: ['users'] })
      toast.success('Member updated')
    } catch (error) {
      toast.error('Failed to update member', {
        description: errorMessage(error, 'An error occurred'),
      })
    }
  }

  const columns = createUserColumns({
    onUpdateField: handleUpdateField,
    canAssignElevatedRoles,
  })

  return (
    <PageContainer>
      <PageHeader
        title="Club Members"
        description={
          canViewMembers && tab === 'members' ? description : undefined
        }
        actions={
          canExportMembers && tab === 'members' ? (
            <ExportUsersDialog filters={filters as ExportUsersFilters} />
          ) : undefined
        }
      />
      <MemberAdminTabs active={tab} access={tabAccess} />
      {tab === 'members' && canViewMembers && (
        <UserDataTable
          data={users}
          columns={columns}
          pagination={pagination}
          filters={filters}
          isLoading={isLoading}
        />
      )}
      {tab === 'albums' && canViewMemberStats && (
        <MemberAlbumStats canViewMembers={canViewMembers} />
      )}
      {tab === 'roles' && canManageRoles && <RoleManager />}
    </PageContainer>
  )
}
