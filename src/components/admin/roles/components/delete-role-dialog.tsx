import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { AlertTriangle } from 'lucide-react'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { deleteRoleFn, type RoleWithCount } from '@/lib/roles'
import { errorMessage } from '@/lib/utils'

interface DeleteRoleDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onClose: () => void
  role: RoleWithCount
}

export function DeleteRoleDialog({
  open,
  onOpenChange,
  onClose,
  role,
}: DeleteRoleDialogProps) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [isLoading, setIsLoading] = useState(false)

  const handleDelete = async () => {
    setIsLoading(true)
    try {
      await deleteRoleFn({ data: { roleId: role.id } })
      toast.success(`Role "${role.name}" deleted`)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['roles'] }),
        queryClient.invalidateQueries({ queryKey: ['users'] }),
      ])
      router.invalidate()
      onClose()
    } catch (error) {
      toast.error(errorMessage(error, 'Failed to delete role'))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-destructive" />
            Delete Role
          </DialogTitle>
          <DialogDescription>
            This action cannot be undone. Are you sure you want to delete this
            role?
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-lg bg-muted/50 p-4">
            <h4 className="font-semibold">{role.name}</h4>
            <p className="mt-1 text-sm text-muted-foreground">
              {role.permissions.length}{' '}
              {role.permissions.length === 1 ? 'permission' : 'permissions'} ·{' '}
              {role.memberCount} {role.memberCount === 1 ? 'member' : 'members'}
            </p>
          </div>

          {role.memberCount > 0 && (
            <Alert>
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                {role.memberCount}{' '}
                {role.memberCount === 1 ? 'member holds' : 'members hold'} this
                role. Deleting it will unassign it from them immediately.
              </AlertDescription>
            </Alert>
          )}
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
          <Button
            variant="destructive"
            onClick={handleDelete}
            disabled={isLoading}
          >
            {isLoading ? 'Deleting...' : 'Delete Role'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
