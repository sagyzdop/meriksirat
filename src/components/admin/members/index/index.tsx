import { useState } from 'react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { MemberAlbumStats } from './components/member-album-stats'
import { RoleManager } from '@/components/admin/members/components/role-management'
import { AdminTabs, memberTabs } from '@/components/shared/admin-tabs'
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
  const [tab, setTab] = useState(
    canViewMembers ? 'members' : canViewMemberStats ? 'albums' : 'roles'
  )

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
        description={canViewMembers ? description : undefined}
        actions={
          canExportMembers && tab === 'members' ? (
            <ExportUsersDialog filters={filters as ExportUsersFilters} />
          ) : undefined
        }
      />
      {canViewMembers && <AdminTabs tabs={memberTabs} />}
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          {canViewMembers && <TabsTrigger value="members">Members</TabsTrigger>}
          {canViewMemberStats && (
            <TabsTrigger value="albums">Albums</TabsTrigger>
          )}
          {canManageRoles && <TabsTrigger value="roles">Roles</TabsTrigger>}
        </TabsList>
        {canViewMembers && (
          <TabsContent value="members">
            <UserDataTable
              data={users}
              columns={columns}
              pagination={pagination}
              filters={filters}
              isLoading={isLoading}
            />
          </TabsContent>
        )}
        {canViewMemberStats && (
          <TabsContent value="albums">
            <MemberAlbumStats canViewMembers={canViewMembers} />
          </TabsContent>
        )}
        {canManageRoles && (
          <TabsContent value="roles">
            <RoleManager />
          </TabsContent>
        )}
      </Tabs>
    </PageContainer>
  )
}
