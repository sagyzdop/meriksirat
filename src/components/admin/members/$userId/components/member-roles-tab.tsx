import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  PERMISSION_MAP,
  effectivePermissions,
  setUserRolesFn,
  type AssignedRole,
  type RoleWithCount,
} from '@/lib/roles'
import { updateUserAdminFn } from '@/lib/user'
import { cn, errorMessage } from '@/lib/utils'

interface MemberRolesTabProps {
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

export function MemberRolesTab({
  user,
  allRoles,
  viewerId,
}: MemberRolesTabProps) {
  const router = useRouter()
  const queryClient = useQueryClient()

  const [selectedIds, setSelectedIds] = useState<Set<number>>(
    () => new Set(user.roles.map((r) => r.id))
  )
  const [isAdminRole, setIsAdminRole] = useState(user.role === 'admin')
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    setSelectedIds(new Set(user.roles.map((r) => r.id)))
    setIsAdminRole(user.role === 'admin')
  }, [user.id, user.role, user.roles])

  const isSelf = user.id === viewerId
  const adminToggleDisabled =
    isSaving || (!isAdminRole && !user.isMember) || (isSelf && isAdminRole)

  const currentIds = useMemo(
    () => new Set(user.roles.map((r) => r.id)),
    [user.roles]
  )
  const rolesChanged =
    currentIds.size !== selectedIds.size ||
    Array.from(selectedIds).some((id) => !currentIds.has(id))
  const adminChanged = (user.role === 'admin') !== isAdminRole
  const hasChanges = rolesChanged || adminChanged

  const combinedPermissions = useMemo(() => {
    const selectedRoleLists = allRoles
      .filter((r) => selectedIds.has(r.id))
      .map((r) => r.permissions)
    return effectivePermissions(selectedRoleLists)
  }, [allRoles, selectedIds])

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

  const handleReset = () => {
    setSelectedIds(new Set(user.roles.map((r) => r.id)))
    setIsAdminRole(user.role === 'admin')
  }

  const handleSave = async () => {
    if (!hasChanges) return
    setIsSaving(true)
    try {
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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['users'] }),
        queryClient.invalidateQueries({ queryKey: ['roles'] }),
      ])
      router.invalidate()
      toast.success('Member roles updated')
    } catch (error) {
      toast.error(errorMessage(error, 'Failed to update roles'))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="max-w-2xl space-y-5">
      <div className="space-y-2">
        <h3 className="text-xs font-medium text-muted-foreground">
          System access
        </h3>
        <label
          htmlFor="member-tab-admin"
          className={cn(
            'flex cursor-pointer items-start gap-3 rounded-md border p-3.5 transition-colors hover:bg-muted/40',
            adminToggleDisabled && 'cursor-not-allowed opacity-60'
          )}
        >
          <Checkbox
            id="member-tab-admin"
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
        <h3 className="text-xs font-medium text-muted-foreground">
          Club roles
        </h3>
        {allRoles.length > 0 ? (
          <div className="divide-y rounded-md border">
            {allRoles.map((role) => {
              const id = `member-tab-role-${role.id}`
              const checked = selectedIds.has(role.id)
              const disabled = isSaving || (!checked && !user.isMember)
              return (
                <label
                  key={role.id}
                  htmlFor={id}
                  className={cn(
                    'flex cursor-pointer items-start gap-3 p-3.5 transition-colors hover:bg-muted/40',
                    checked && 'bg-muted/30',
                    disabled && 'cursor-not-allowed opacity-60'
                  )}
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
                  <div className="min-w-0 space-y-0.5 leading-snug">
                    <div className="text-sm font-medium">{role.name}</div>
                    <p className="text-xs text-muted-foreground">
                      {role.permissions.length > 0
                        ? role.permissions
                            .map((perm) => PERMISSION_MAP[perm].label)
                            .join(', ')
                        : 'No permissions'}
                    </p>
                  </div>
                </label>
              )
            })}
          </div>
        ) : (
          <div className="rounded-md border p-4 text-sm text-muted-foreground">
            No custom roles created yet. Create roles from the Roles tab under
            Club Members.
          </div>
        )}
      </div>

      <div className="space-y-1.5 rounded-md border bg-muted/30 p-3.5">
        <div className="text-xs font-medium">
          {isAdminRole
            ? 'Effective permissions (All — Admin super-user)'
            : `Effective permissions (${combinedPermissions.length})`}
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {isAdminRole
            ? 'Admin passes every permission check automatically.'
            : combinedPermissions.length > 0
              ? combinedPermissions
                  .map((perm) => PERMISSION_MAP[perm].label)
                  .join(' · ')
              : 'No admin permissions — plain club member.'}
        </p>
      </div>

      <div className="flex items-center gap-2">
        <Button onClick={handleSave} disabled={isSaving || !hasChanges}>
          {isSaving ? 'Saving...' : 'Save roles'}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={handleReset}
          disabled={isSaving || !hasChanges}
        >
          Reset
        </Button>
      </div>
    </div>
  )
}
