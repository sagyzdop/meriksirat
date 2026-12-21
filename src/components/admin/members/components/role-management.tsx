import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { Edit, MoreHorizontal, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { PERMISSION_LABELS, type Permission } from '@/lib/roles/permissions'
import {
  createRoleFn,
  updateRoleFn,
  deleteRoleFn,
  getRolesFn,
  getMemberRolesFn,
  setMemberRoleFn,
} from '@/lib/roles/functions'
import { errorMessage } from '@/lib/utils'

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
    name: 'Requests & albums',
    permissions: [
      'canManageRequests',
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
  } = useQuery({
    queryKey: rolesKey,
    queryFn: () => getRolesFn(),
  })
  const returnFocusId = useRef('add-role')
  const [editorOpen, setEditorOpen] = useState(false)
  const [roleId, setRoleId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [permissions, setPermissions] = useState<Permission[]>([])
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<
    (typeof roles)[number] | null
  >(null)
  function openEditor(role?: (typeof roles)[number]) {
    returnFocusId.current = role ? `role-actions-${role.id}` : 'add-role'
    setRoleId(role?.id ?? null)
    setName(role?.name ?? '')
    setPermissions(role?.permissions ?? [])
    setEditorOpen(true)
  }
  async function mutate(action: () => Promise<unknown>, success: string) {
    setSaving(true)
    try {
      await action()
      await queryClient.invalidateQueries({ queryKey: rolesKey })
      await router.invalidate()
      setEditorOpen(false)
      setDeleteTarget(null)
      toast.success(success)
    } catch (error) {
      toast.error(errorMessage(error, 'Could not update role'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex justify-end">
        <Button
          id="add-role"
          onClick={() => openEditor()}
          disabled={isPending || isError || saving}
        >
          <Plus className="size-4" /> Add role
        </Button>
      </div>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Role</TableHead>
              <TableHead>Permissions</TableHead>
              <TableHead className="w-12">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isPending ? (
              <TableRow>
                <TableCell
                  colSpan={3}
                  className="h-24 text-center text-muted-foreground"
                  role="status"
                >
                  Loading roles…
                </TableCell>
              </TableRow>
            ) : isError ? (
              <TableRow>
                <TableCell
                  colSpan={3}
                  className="h-24 text-center"
                  role="alert"
                >
                  Could not load roles.{' '}
                  <Button variant="link" onClick={() => refetch()}>
                    Retry
                  </Button>
                </TableCell>
              </TableRow>
            ) : (
              <>
                {roles.map((role) => (
                  <TableRow key={role.id}>
                    <TableCell className="font-medium">{role.name}</TableCell>
                    <TableCell className="tabular-nums">
                      {role.permissions.length}
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            id={`role-actions-${role.id}`}
                            variant="ghost"
                            size="icon"
                            className="size-8"
                            disabled={saving}
                            aria-label={`Actions for ${role.name}`}
                          >
                            <MoreHorizontal className="size-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => openEditor(role)}>
                            <Edit className="size-4" /> Edit
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-destructive"
                            onClick={() => setDeleteTarget(role)}
                          >
                            <Trash2 className="size-4" /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
                {!roles.length && (
                  <TableRow>
                    <TableCell
                      colSpan={3}
                      className="h-24 text-center text-muted-foreground"
                    >
                      No custom roles yet.
                    </TableCell>
                  </TableRow>
                )}
              </>
            )}
          </TableBody>
        </Table>
      </div>
      <p className="text-sm text-muted-foreground">
        System administrators have full access.
      </p>

      <Dialog
        open={editorOpen}
        onOpenChange={(open) => {
          if (!saving) setEditorOpen(open)
        }}
      >
        <DialogContent
          className="sm:max-w-2xl"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            document.getElementById(returnFocusId.current)?.focus()
          }}
        >
          <DialogHeader>
            <DialogTitle>{roleId ? 'Edit role' : 'Add role'}</DialogTitle>
            <DialogDescription className="sr-only">
              Set the role name and permissions.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault()
              if (!name.trim()) return
              void mutate(
                () =>
                  roleId
                    ? updateRoleFn({ data: { roleId, name, permissions } })
                    : createRoleFn({ data: { name, permissions } }),
                roleId ? 'Role saved' : 'Role created'
              )
            }}
          >
            <div className="max-h-[58vh] overflow-y-auto space-y-5 px-1">
              <div className="space-y-2">
                <Label htmlFor="role-name">Role name</Label>
                <Input
                  id="role-name"
                  required
                  maxLength={80}
                  value={name}
                  disabled={saving}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              {permissionGroups.map((group) => (
                <fieldset key={group.name} className="space-y-3">
                  <legend className="text-sm font-medium">{group.name}</legend>
                  <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                    {group.permissions.map((permission) => {
                      const id = `permission-${permission}`
                      return (
                        <div
                          key={permission}
                          className="flex items-start gap-2"
                        >
                          <Checkbox
                            id={id}
                            checked={permissions.includes(permission)}
                            disabled={saving}
                            onCheckedChange={(checked) =>
                              setPermissions((previous) =>
                                checked === true
                                  ? [...previous, permission]
                                  : previous.filter(
                                      (value) => value !== permission
                                    )
                              )
                            }
                          />
                          <Label htmlFor={id} className="leading-5 font-normal">
                            {PERMISSION_LABELS[permission]}
                          </Label>
                        </div>
                      )
                    })}
                  </div>
                </fieldset>
              ))}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditorOpen(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving || !name.trim()}>
                {saving ? 'Saving…' : roleId ? 'Save changes' : 'Create role'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !saving) setDeleteTarget(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete role?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.name} will be removed from all assigned members.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={saving}
              onClick={(event) => {
                event.preventDefault()
                if (deleteTarget)
                  void mutate(
                    () => deleteRoleFn({ data: { roleId: deleteTarget.id } }),
                    'Role deleted'
                  )
              }}
            >
              {saving ? 'Deleting…' : 'Delete role'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Changes save immediately.</p>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12">
                <span className="sr-only">Assigned</span>
              </TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Permissions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {roles.map((role) => {
              const checked = assigned.some((item) => item.id === role.id)
              return (
                <TableRow key={role.id}>
                  <TableCell>
                    <Checkbox
                      checked={checked}
                      disabled={busy}
                      aria-label={`Assign ${role.name}`}
                      onCheckedChange={async (value) => {
                        const next = value === true
                        setBusy(true)
                        try {
                          await setMemberRoleFn({
                            data: { userId, roleId: role.id, assigned: next },
                          })
                          await queryClient.invalidateQueries({
                            queryKey: rolesKey,
                          })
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
                  </TableCell>
                  <TableCell className="font-medium">{role.name}</TableCell>
                  <TableCell className="tabular-nums">
                    {role.permissions.length}
                  </TableCell>
                </TableRow>
              )
            })}
            {!roles.length && (
              <TableRow>
                <TableCell
                  colSpan={3}
                  className="h-24 text-center text-muted-foreground"
                >
                  No roles have been created.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
