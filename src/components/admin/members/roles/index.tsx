import { useState } from 'react'
import { Plus } from 'lucide-react'
import { AdminTabs, getMemberTabs } from '@/components/shared/admin-tabs'
import { Button } from '@/components/ui/button'
import { PageContainer } from '@/components/layout/page-container'
import { PageHeader } from '@/components/layout/page-header'
import type { RoleWithCount } from '@/lib/roles'
import { RoleDataTable } from './components/role-data-table'
import { RoleFormDialog } from './components/role-form-dialog'
import { DeleteRoleDialog } from './components/delete-role-dialog'

interface PageProps {
  roles: RoleWithCount[]
  isLoading?: boolean
}

export function Page({ roles, isLoading = false }: PageProps) {
  const [createOpen, setCreateOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [selectedRole, setSelectedRole] = useState<RoleWithCount | null>(null)

  const handleEdit = (role: RoleWithCount) => {
    setSelectedRole(role)
    setEditOpen(true)
  }

  const handleDelete = (role: RoleWithCount) => {
    setSelectedRole(role)
    setDeleteOpen(true)
  }

  const handleClose = () => {
    setCreateOpen(false)
    setEditOpen(false)
    setDeleteOpen(false)
    setSelectedRole(null)
  }

  const description =
    roles.length > 0
      ? `Managing ${roles.length} role${roles.length === 1 ? '' : 's'} · Admin only`
      : 'No custom roles yet'

  return (
    <PageContainer>
      <PageHeader
        title="Club Members"
        description={description}
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="mr-2 h-4 w-4" />
            Add Role
          </Button>
        }
      />

      <AdminTabs tabs={getMemberTabs(true)} />

      <RoleDataTable
        roles={roles}
        onEdit={handleEdit}
        onDelete={handleDelete}
        isLoading={isLoading}
      />

      <RoleFormDialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open)
          if (!open) handleClose()
        }}
        onClose={handleClose}
      />

      {selectedRole && (
        <>
          <RoleFormDialog
            open={editOpen}
            onOpenChange={(open) => {
              setEditOpen(open)
              if (!open) handleClose()
            }}
            onClose={handleClose}
            role={selectedRole}
          />

          <DeleteRoleDialog
            open={deleteOpen}
            onOpenChange={(open) => {
              setDeleteOpen(open)
              if (!open) handleClose()
            }}
            onClose={handleClose}
            role={selectedRole}
          />
        </>
      )}
    </PageContainer>
  )
}
