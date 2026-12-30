import { Edit, MoreHorizontal, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { LoadingOverlay } from '@/components/shared/loading-overlay'
import { PERMISSION_MAP, type RoleWithCount } from '@/lib/roles'

interface RoleDataTableProps {
  roles: RoleWithCount[]
  onEdit: (role: RoleWithCount) => void
  onDelete: (role: RoleWithCount) => void
  isLoading?: boolean
}

const VISIBLE_PERMISSION_LIMIT = 3

function PermissionsSummary({ role }: { role: RoleWithCount }) {
  if (role.permissions.length === 0) {
    return (
      <span className="text-sm italic text-muted-foreground">
        No permissions
      </span>
    )
  }

  const labels = role.permissions.map((perm) => PERMISSION_MAP[perm].label)
  const visible = labels.slice(0, VISIBLE_PERMISSION_LIMIT).join(', ')
  const overflow = labels.length - VISIBLE_PERMISSION_LIMIT

  if (overflow <= 0) {
    return <span className="text-sm text-muted-foreground">{visible}</span>
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="inline-flex max-w-full items-center gap-2">
          <span className="truncate text-sm text-muted-foreground">
            {visible}
          </span>
          <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
            +{overflow}
          </span>
        </div>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">
        <p className="text-xs leading-relaxed">{labels.join(' · ')}</p>
      </TooltipContent>
    </Tooltip>
  )
}

export function RoleDataTable({
  roles,
  onEdit,
  onDelete,
  isLoading = false,
}: RoleDataTableProps) {
  return (
    <div className="space-y-4">
      <div className="relative overflow-x-auto rounded-md border">
        {isLoading && <LoadingOverlay />}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="whitespace-nowrap">Role</TableHead>
              <TableHead className="whitespace-nowrap">Permissions</TableHead>
              <TableHead className="whitespace-nowrap">Members</TableHead>
              <TableHead className="w-16 whitespace-nowrap">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {roles.length > 0 ? (
              roles.map((role) => (
                <TableRow key={role.id}>
                  <TableCell className="whitespace-nowrap font-medium">
                    {role.name}
                  </TableCell>
                  <TableCell className="max-w-[480px]">
                    <PermissionsSummary role={role} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Badge variant="outline">
                      {role.memberCount}{' '}
                      {role.memberCount === 1 ? 'member' : 'members'}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Open menu</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => onEdit(role)}>
                          <Edit className="mr-2 h-4 w-4" />
                          Edit
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => onDelete(role)}
                          className="text-destructive"
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={4} className="h-24 text-center">
                  No custom roles found.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <div className="text-xs text-muted-foreground">
        {roles.length} {roles.length === 1 ? 'role' : 'roles'} total · System
        Admin access is managed per member
      </div>
    </div>
  )
}
