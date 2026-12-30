import { AdminTabs, getMemberTabs } from '@/components/shared/admin-tabs'
import { createUserColumns, UserField } from './components/user-columns'
import { UserDataTable } from './components/user-data-table'
import { PageContainer } from '@/components/layout/page-container'
import { PageHeader } from '@/components/layout/page-header'
import { ExportUsersDialog } from '@/components/shared/export-users-dialog'
import { updateUserAdminFn } from '@/lib/user'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { User } from '@/lib/user/types'
import type { RoleWithCount } from '@/lib/roles'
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
  users: User[]
  pagination: PaginationMeta
  filters: Filters
  availableRoles?: RoleWithCount[]
  canManageRoles?: boolean
  viewerId?: string
  isLoading?: boolean
}

export function Page({
  users,
  pagination,
  filters,
  availableRoles = [],
  canManageRoles = false,
  viewerId,
  isLoading = false,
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
          : { status: value as 'Active' | 'Inactive' | 'Alumni' }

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
    availableRoles,
    canManageRoles,
    viewerId,
  })

  const roleFilterOptions = [
    { value: 'admin', label: 'Admin' },
    ...availableRoles.map((role) => ({
      value: `role:${role.id}`,
      label: role.name,
    })),
    { value: 'member', label: 'Member (no roles)' },
  ]

  return (
    <PageContainer>
      <PageHeader
        title="Club Members"
        description={description}
        actions={<ExportUsersDialog filters={filters as ExportUsersFilters} />}
      />
      <AdminTabs tabs={getMemberTabs(canManageRoles)} />
      <UserDataTable
        data={users}
        columns={columns}
        pagination={pagination}
        filters={filters}
        roleOptions={roleFilterOptions}
        isLoading={isLoading}
      />
    </PageContainer>
  )
}
