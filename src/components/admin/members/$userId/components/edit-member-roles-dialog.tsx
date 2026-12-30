import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  PERMISSION_MAP,
  setUserRolesFn,
  type AssignedRole,
  type RoleWithCount,
} from '@/lib/roles'
import { updateUserAdminFn } from '@/lib/user'
import { errorMessage } from '@/lib/utils'

interface EditMemberRolesDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  user: {
    id: string
    name: string
    role: string | null
    roles: AssignedRole[]
    isMember: boolean
  }
  allRoles: RoleWithCount[]
  viewerId?: string
}

export function EditMemberRolesDialog({
  open,
  onOpenChange,
  user,
  allRoles,
  viewerId,
}: EditMemberRolesDialogProps) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [selectedIds, setSelectedIds] = useState<Set<number>>(
    () => new Set(user.roles.map((r) => r.id))
  )
  const [isAdminRole, setIsAdminRole] = useState(user.role === 'admin')
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    if (open) {
      setSelectedIds(new Set(user.roles.map((r) => r.id)))
      setIsAdminRole(user.role === 'admin')
    }
  }, [open, user.role, user.roles])

  const isSelf = user.id === viewerId
  const adminToggleDisabled =
    isSaving || (!isAdminRole && !user.isMember) || (isSelf && isAdminRole)

  const toggleRole = (roleId: number, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (checked) {
        next.add(roleId)
      } else {
        next.delete(roleId)
      }
      return next
    })
  }

  const handleSave = async () => {
    setIsSaving(true)
    try {
      const currentIds = new Set(user.roles.map((r) => r.id))
      const rolesChanged =
        currentIds.size !== selectedIds.size ||
        Array.from(selectedIds).some((id) => !currentIds.has(id))
      const adminChanged = (user.role === 'admin') !== isAdminRole

      if (rolesChanged) {
        await setUserRolesFn({
          data: { userId: user.id, roleIds: Array.from(selectedIds) },
        })
      }

      if (adminChanged) {
        await updateUserAdminFn({
          data: {
            userId: user.id,
            role: isAdminRole ? 'admin' : 'user',
          },
        })
      }

      if (rolesChanged || adminChanged) {
        toast.success('Member roles updated')
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['users'] }),
          queryClient.invalidateQueries({ queryKey: ['roles'] }),
        ])
        router.invalidate()
      }

      onOpenChange(false)
    } catch (error) {
      toast.error(errorMessage(error, 'Failed to update roles'))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Edit Roles</DialogTitle>
          <DialogDescription>
            Choose club roles for {user.name}. Effective permissions are the
            union of all assigned roles.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <h4 className="text-sm font-medium text-muted-foreground">
              System access
            </h4>
            <label
              htmlFor="member-role-admin"
              className="flex cursor-pointer items-start gap-3 rounded-md border p-3 hover:bg-muted/40"
            >
              <Checkbox
                id="member-role-admin"
                checked={isAdminRole}
                disabled={adminToggleDisabled}
                onCheckedChange={(value) => setIsAdminRole(value === true)}
                className="mt-0.5"
              />
              <div className="space-y-0.5 leading-snug">
                <div className="text-sm font-medium">Admin (super-user)</div>
                <p className="text-xs text-muted-foreground">
                  Passes every permission check and can manage roles, bans,
                  broadcasts, club code and storage accounts.
                  {isSelf && isAdminRole
                    ? ' You cannot remove your own admin access.'
                    : !user.isMember
                      ? ' Only club members can hold admin access.'
                      : ''}
                </p>
              </div>
            </label>
          </div>

          <div className="space-y-2">
            <h4 className="text-sm font-medium text-muted-foreground">
              Club roles
            </h4>
            {allRoles.length > 0 ? (
              <div className="space-y-2">
                {allRoles.map((role) => {
                  const id = `member-role-${role.id}`
                  const checked = selectedIds.has(role.id)
                  const disabled = isSaving || (!checked && !user.isMember)
                  return (
                    <label
                      key={role.id}
                      htmlFor={id}
                      className="flex cursor-pointer items-start gap-3 rounded-md border p-3 hover:bg-muted/40"
                    >
                      <Checkbox
                        id={id}
                        checked={checked}
                        disabled={disabled}
                        onCheckedChange={(value) =>
                          toggleRole(role.id, value === true)
                        }
                        className="mt-0.5"
                      />
                      <div className="space-y-0.5 leading-snug">
                        <div className="text-sm font-medium">{role.name}</div>
                        <p className="text-xs text-muted-foreground">
                          {role.permissions.length > 0
                            ? role.permissions
                                .map((p) => PERMISSION_MAP[p].label)
                                .join(', ')
                            : 'No permissions'}
                        </p>
                      </div>
                    </label>
                  )
                })}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                No custom roles created yet. Create roles from the Roles page.
              </p>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSaving}
          >
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving ? 'Saving...' : 'Save Roles'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
