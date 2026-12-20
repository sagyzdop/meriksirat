import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { ChevronRight, Plus, Shield, ShieldCheck, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  PERMISSIONS,
  PERMISSION_LABELS,
  type Permission,
} from '@/lib/roles/permissions'
import {
  createRoleFn,
  updateRoleFn,
  deleteRoleFn,
  getRolesFn,
  getMemberRolesFn,
  setMemberRoleFn,
} from '@/lib/roles/functions'
import { cn, errorMessage } from '@/lib/utils'

const rolesKey = ['roles'] as const
const permissionGroups: { name: string; permissions: Permission[] }[] = [
  {
    name: 'Members & equipment',
    permissions: [
      'canViewMembers',
      'canManageMembers',
      'canManageClearance',
      'canManageEquipment',
      'canManageBookings',
      'canViewFlamekeepers',
      'canManageBirthdays',
    ],
  },
  {
    name: 'Albums & publishing',
    permissions: [
      'canViewAlbumsAdmin',
      'canManageAlbumStorage',
      'canReviewAlbums',
      'canApprovePublication',
    ],
  },
  {
    name: 'Administration & statistics',
    permissions: [
      'canViewDashboard',
      'canManageSettings',
      'canViewMemberStats',
    ],
  },
  {
    name: 'Notifications',
    permissions: ['canReceiveWeeklyReport', 'canReceiveOverdueNotifications'],
  },
  {
    name: 'Reserved capabilities',
    permissions: [
      'canManageBookingSettings',
      'canAccessBoardArea',
      'canManageRequests',
      'canManageRoles',
    ],
  },
]

export function RoleManager() {
  const queryClient = useQueryClient()
  const router = useRouter()
  const {
    data: roles = [],
    isPending,
    isError,
    refetch,
  } = useQuery({ queryKey: rolesKey, queryFn: () => getRolesFn() })
  const [roleId, setRoleId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [permissions, setPermissions] = useState<Permission[]>([])
  const [saving, setSaving] = useState(false)
  function reset() {
    setRoleId(null)
    setName('')
    setPermissions([])
  }
  async function mutate(
    action: () => Promise<unknown>,
    success: string,
    clear = true
  ) {
    setSaving(true)
    try {
      await action()
      await queryClient.invalidateQueries({ queryKey: rolesKey })
      await router.invalidate()
      if (clear) reset()
      toast.success(success)
    } catch (error) {
      toast.error(errorMessage(error, 'Could not update role'))
    } finally {
      setSaving(false)
    }
  }
  const selectedRole = roles.find((role) => role.id === roleId)
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">
            Roles &amp; permissions
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Define reusable roles, then assign them to club members.
          </p>
        </div>
        <Button type="button" onClick={reset} disabled={saving}>
          <Plus /> New role
        </Button>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(230px,0.7fr)_minmax(0,2fr)]">
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <h3 className="text-sm font-semibold">Custom roles</h3>
            <Badge variant="secondary">{roles.length}</Badge>
          </div>
          <div className="space-y-1 p-2">
            {isPending && (
              <p className="p-3 text-sm text-muted-foreground" role="status">
                Loading roles…
              </p>
            )}
            {isError && (
              <div className="p-3 text-sm" role="alert">
                Could not load roles.{' '}
                <Button
                  type="button"
                  size="sm"
                  variant="link"
                  onClick={() => refetch()}
                >
                  Retry
                </Button>
              </div>
            )}
            {!isPending && !isError && !roles.length && (
              <p className="p-3 text-sm text-muted-foreground">
                No custom roles yet.
              </p>
            )}
            {roles.map((role) => (
              <button
                key={role.id}
                type="button"
                aria-pressed={roleId === role.id}
                disabled={saving}
                className={cn(
                  'flex w-full items-center gap-3 rounded-lg border border-transparent p-3 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
                  roleId === role.id && 'border-primary/30 bg-primary/10'
                )}
                onClick={() => {
                  setRoleId(role.id)
                  setName(role.name)
                  setPermissions(role.permissions)
                }}
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-md border bg-background text-primary">
                  <Shield className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-sm font-medium">
                    {role.name}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {role.permissions.length} permissions
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </div>
          <div className="flex items-start gap-3 border-t p-4">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
            <div>
              <p className="text-sm font-medium">System administrator</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Always has full access. This system role cannot be edited here.
              </p>
            </div>
          </div>
        </div>
        <form
          className="overflow-hidden rounded-xl border bg-card"
          onSubmit={(event) => {
            event.preventDefault()
            void mutate(
              () =>
                roleId
                  ? updateRoleFn({ data: { roleId, name, permissions } })
                  : createRoleFn({ data: { name, permissions } }),
              roleId ? 'Role saved' : 'Role created',
              !roleId
            )
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4 sm:p-5">
            <div>
              <h3 className="text-lg font-semibold">
                {roleId ? 'Edit role' : 'Create role'}
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Select only the access this role needs.
              </p>
            </div>
            <Badge
              variant="outline"
              className="h-auto px-2.5 py-1 tabular-nums"
            >
              {permissions.length} / {PERMISSIONS.length} permissions
            </Badge>
          </div>
          <div className="space-y-5 p-4 sm:p-5">
            <div className="space-y-2">
              <label className="block text-sm font-medium" htmlFor="role-name">
                Role name
              </label>
              <Input
                id="role-name"
                placeholder="e.g. Album reviewer"
                required
                maxLength={80}
                value={name}
                disabled={saving}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="divide-y rounded-lg border bg-background">
              {permissionGroups.map((group) => (
                <fieldset
                  key={group.name}
                  className="min-w-0 px-3 py-3 sm:px-4"
                >
                  <legend className="sr-only">{group.name}</legend>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold">{group.name}</h4>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {
                        group.permissions.filter((p) => permissions.includes(p))
                          .length
                      }{' '}
                      of {group.permissions.length}
                    </span>
                  </div>
                  <div className="grid gap-1 sm:grid-cols-2">
                    {group.permissions.map((permission) => (
                      <label
                        key={permission}
                        className="flex min-h-10 cursor-pointer items-start gap-2.5 rounded-md p-2 text-sm hover:bg-muted/70"
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-ring"
                          disabled={saving}
                          checked={permissions.includes(permission)}
                          onChange={(e) =>
                            setPermissions((previous) =>
                              e.target.checked
                                ? [...previous, permission]
                                : previous.filter(
                                    (value) => value !== permission
                                  )
                            )
                          }
                        />
                        <span className="min-w-0">
                          {PERMISSION_LABELS[permission]}
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t p-4 sm:p-5">
            {selectedRole ? (
              <Button
                type="button"
                variant="destructive"
                disabled={saving}
                onClick={() => {
                  if (
                    window.confirm(
                      `Delete ${selectedRole.name} and all assignments?`
                    )
                  )
                    void mutate(
                      () => deleteRoleFn({ data: { roleId: selectedRole.id } }),
                      'Role deleted'
                    )
                }}
              >
                <Trash2 /> Delete role
              </Button>
            ) : (
              <span />
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={reset}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={saving || !name.trim() || isError || isPending}
              >
                {saving ? 'Saving…' : roleId ? 'Save changes' : 'Create role'}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </section>
  )
}

export function MemberRoles({ userId }: { userId: string }) {
  const queryClient = useQueryClient()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const {
    data: roles = [],
    isError: rolesError,
    isPending: rolesPending,
  } = useQuery({ queryKey: rolesKey, queryFn: () => getRolesFn() })
  const {
    data: assigned = [],
    isPending,
    isError,
  } = useQuery({
    queryKey: [...rolesKey, userId],
    queryFn: () => getMemberRolesFn({ data: { userId } }),
  })
  if (rolesError || isError)
    return <p role="alert">Could not load role assignments</p>
  if (rolesPending || isPending) return <p role="status">Loading roles…</p>
  const grants = new Set(assigned.flatMap((role) => role.permissions))
  return (
    <div className="max-w-xl space-y-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary">{assigned.length} assigned</Badge>
        <Badge variant="outline">{grants.size} selected grants</Badge>
      </div>
      <p className="text-sm text-muted-foreground">
        Permissions are combined across assigned roles. Changes save
        immediately.
      </p>
      {!roles.length && (
        <p className="text-sm text-muted-foreground">
          No roles have been created.
        </p>
      )}
      <div className="space-y-1.5">
        {roles.map((role) => {
          const checked = assigned.some((item) => item.id === role.id)
          return (
            <label
              key={role.id}
              className={cn(
                'flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/50',
                checked && 'border-primary/30 bg-primary/5'
              )}
            >
              <input
                type="checkbox"
                className="size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-ring"
                disabled={busy}
                checked={checked}
                onChange={async (event) => {
                  const next = event.target.checked
                  setBusy(true)
                  try {
                    await setMemberRoleFn({
                      data: { userId, roleId: role.id, assigned: next },
                    })
                    await queryClient.invalidateQueries({ queryKey: rolesKey })
                    await router.invalidate()
                    toast.success(next ? 'Role assigned' : 'Role removed')
                  } catch (error) {
                    toast.error(
                      errorMessage(error, 'Could not update assignment')
                    )
                  } finally {
                    setBusy(false)
                  }
                }}
              />
              <span className="min-w-0 flex-1">
                <span className="block break-words font-medium">
                  {role.name}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {role.permissions.length} permissions
                </span>
              </span>
              {checked && (
                <ShieldCheck className="size-4 shrink-0 text-primary" />
              )}
            </label>
          )
        })}
      </div>
    </div>
  )
}
