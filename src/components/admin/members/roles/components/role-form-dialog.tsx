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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  PERMISSION_DEFINITIONS,
  createRoleFn,
  updateRoleFn,
  type Permission,
  type RoleWithCount,
} from '@/lib/roles'
import { errorMessage } from '@/lib/utils'

interface RoleFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onClose: () => void
  role?: RoleWithCount
}

const GROUPS = [
  { key: 'club' as const, title: 'Club operations' },
  { key: 'requests' as const, title: 'Requests & albums' },
]

export function RoleFormDialog({
  open,
  onOpenChange,
  onClose,
  role,
}: RoleFormDialogProps) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const isEditing = Boolean(role)

  const [name, setName] = useState(role?.name ?? '')
  const [selected, setSelected] = useState<Set<Permission>>(
    () => new Set(role?.permissions ?? [])
  )
  const [nameError, setNameError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    if (open) {
      setName(role?.name ?? '')
      setSelected(new Set(role?.permissions ?? []))
      setNameError(null)
    }
  }, [open, role])

  const togglePermission = (permission: Permission, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (checked) {
        next.add(permission)
      } else {
        next.delete(permission)
      }
      return next
    })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setNameError('Role name is required')
      return
    }

    setIsLoading(true)
    setNameError(null)

    try {
      const permissions = Array.from(selected)
      if (role) {
        await updateRoleFn({
          data: { roleId: role.id, name: trimmed, permissions },
        })
        toast.success('Role updated')
      } else {
        await createRoleFn({
          data: { name: trimmed, permissions },
        })
        toast.success('Role created')
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['roles'] }),
        queryClient.invalidateQueries({ queryKey: ['users'] }),
      ])
      router.invalidate()
      onClose()
    } catch (error) {
      const message = errorMessage(
        error,
        isEditing ? 'Failed to update role' : 'Failed to create role'
      )
      if (message.toLowerCase().includes('already exists')) {
        setNameError(message)
      } else {
        toast.error(message)
      }
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-[540px]">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Edit Role' : 'Create Role'}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? 'Rename this role or change the permissions it grants.'
              : 'Create a club role and choose which permissions it grants.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="role-name">Name *</Label>
            <Input
              id="role-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Quality & Technical"
              disabled={isLoading}
              className={nameError ? 'border-destructive' : ''}
            />
            {nameError && (
              <p className="text-sm text-destructive">{nameError}</p>
            )}
          </div>

          <div className="space-y-4">
            {GROUPS.map((group) => (
              <div key={group.key} className="space-y-2.5">
                <h4 className="text-sm font-medium text-muted-foreground">
                  {group.title}
                </h4>
                <div className="space-y-2">
                  {PERMISSION_DEFINITIONS.filter(
                    (def) => def.group === group.key
                  ).map((def) => {
                    const id = `perm-${def.key}`
                    const checked = selected.has(def.key)
                    return (
                      <label
                        key={def.key}
                        htmlFor={id}
                        className="flex cursor-pointer items-start gap-3 rounded-md border p-3 hover:bg-muted/40"
                      >
                        <Checkbox
                          id={id}
                          checked={checked}
                          onCheckedChange={(value) =>
                            togglePermission(def.key, value === true)
                          }
                          disabled={isLoading}
                          className="mt-0.5"
                        />
                        <div className="space-y-0.5 leading-snug">
                          <div className="text-sm font-medium">{def.label}</div>
                          <p className="text-xs text-muted-foreground">
                            {def.description}
                          </p>
                        </div>
                      </label>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isLoading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading || !name.trim()}>
              {isLoading
                ? isEditing
                  ? 'Saving...'
                  : 'Creating...'
                : isEditing
                  ? 'Save Changes'
                  : 'Create Role'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
