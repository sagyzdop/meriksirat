import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ChevronDown } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Separator } from '@/components/ui/separator'
import {
  setUserRolesFn,
  type AssignedRole,
  type RoleWithCount,
} from '@/lib/roles'
import { updateUserAdminFn } from '@/lib/user'
import { cn, errorMessage } from '@/lib/utils'

interface RolePickerPopoverProps {
  user: {
    id: string
    name: string
    role: string | null
    roles: AssignedRole[]
  }
  allRoles: RoleWithCount[]
  canManageRoles: boolean
  viewerId?: string
}

function RoleSummaryContent({
  role,
  roles,
}: {
  role: string | null
  roles: AssignedRole[]
}) {
  const isAdminUser = role === 'admin'

  if (isAdminUser) {
    return (
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="truncate text-foreground">Admin</span>
        {roles.length > 0 && (
          <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium leading-none text-muted-foreground">
            +{roles.length}
          </span>
        )}
      </span>
    )
  }

  if (roles.length === 0) {
    return <span className="truncate text-foreground">Member</span>
  }

  if (roles.length === 1) {
    return <span className="truncate text-foreground">{roles[0].name}</span>
  }

  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className="truncate text-foreground">{roles[0].name}</span>
      <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium leading-none text-muted-foreground">
        +{roles.length - 1}
      </span>
    </span>
  )
}

export function RolePickerPopover({
  user,
  allRoles,
  canManageRoles,
  viewerId,
}: RolePickerPopoverProps) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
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

  if (!canManageRoles) {
    const isAdminUser = user.role === 'admin'
    const labels = [
      ...(isAdminUser ? ['Admin'] : []),
      ...user.roles.map((r) => r.name),
    ]
    const text = labels.length > 0 ? labels.join(', ') : 'Member'
    return (
      <span
        className="inline-block max-w-[200px] truncate text-sm text-foreground"
        title={text}
      >
        {text}
      </span>
    )
  }

  const isSelf = user.id === viewerId
  const adminToggleDisabled = isSaving || (isSelf && isAdminRole)

  const currentIds = new Set(user.roles.map((r) => r.id))
  const rolesChanged =
    currentIds.size !== selectedIds.size ||
    Array.from(selectedIds).some((id) => !currentIds.has(id))
  const adminChanged = (user.role === 'admin') !== isAdminRole
  const hasChanges = rolesChanged || adminChanged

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

  const handleApply = async () => {
    if (!hasChanges) {
      setOpen(false)
      return
    }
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
      toast.success('Member roles updated')
      setOpen(false)
    } catch (error) {
      toast.error(errorMessage(error, 'Failed to update roles'))
    } finally {
      setIsSaving(false)
    }
  }

  const selectedCount = selectedIds.size + (isAdminRole ? 1 : 0)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'inline-flex h-8 w-52 items-center justify-between gap-2 rounded-md border border-input bg-transparent px-2.5 text-sm shadow-xs transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
            open && 'border-primary ring-1 ring-primary'
          )}
        >
          <RoleSummaryContent role={user.role} roles={user.roles} />
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-72 p-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-3 py-2.5">
          <div className="text-sm font-medium">Assign roles</div>
          <p className="truncate text-xs text-muted-foreground">
            {user.name} · permissions combine
          </p>
        </div>

        <Separator />

        <div className="max-h-56 space-y-0.5 overflow-y-auto p-1.5">
          {allRoles.length > 0 ? (
            allRoles.map((role) => {
              const id = `inline-role-${user.id}-${role.id}`
              const checked = selectedIds.has(role.id)
              return (
                <label
                  key={role.id}
                  htmlFor={id}
                  className={cn(
                    'flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted/60',
                    checked && 'bg-muted/60'
                  )}
                >
                  <Checkbox
                    id={id}
                    checked={checked}
                    disabled={isSaving}
                    onCheckedChange={(value) =>
                      toggleRole(role.id, value === true)
                    }
                  />
                  <span
                    className={cn('flex-1 truncate', checked && 'font-medium')}
                  >
                    {role.name}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {role.permissions.length}{' '}
                    {role.permissions.length === 1 ? 'perm' : 'perms'}
                  </span>
                </label>
              )
            })
          ) : (
            <p className="px-2 py-3 text-center text-xs text-muted-foreground">
              No custom roles yet. Create roles in the Roles tab.
            </p>
          )}
        </div>

        <Separator />

        <div className="p-1.5">
          <label
            htmlFor={`inline-role-admin-${user.id}`}
            className={cn(
              'flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 transition-colors hover:bg-muted/60',
              adminToggleDisabled && 'cursor-not-allowed opacity-60'
            )}
          >
            <Checkbox
              id={`inline-role-admin-${user.id}`}
              checked={isAdminRole}
              disabled={adminToggleDisabled}
              onCheckedChange={(value) => setIsAdminRole(value === true)}
              className="mt-0.5"
            />
            <div className="min-w-0 leading-snug">
              <div className="text-sm font-medium">Admin (super-user)</div>
              <p className="text-xs text-muted-foreground">
                {isSelf && isAdminRole
                  ? 'You cannot remove your own admin access.'
                  : 'Passes every check + manages roles'}
              </p>
            </div>
          </label>
        </div>

        <Separator />

        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <span className="text-xs text-muted-foreground">
            {selectedCount === 0
              ? 'Plain member'
              : `${selectedCount} ${selectedCount === 1 ? 'role' : 'roles'} selected`}
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs"
              disabled={isSaving}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-7 px-2.5 text-xs"
              disabled={isSaving || !hasChanges}
              onClick={handleApply}
            >
              {isSaving ? 'Saving...' : 'Apply'}
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
