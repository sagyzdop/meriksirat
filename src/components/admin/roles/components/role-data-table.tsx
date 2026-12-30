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
import { LoadingOverlay } from '@/components/shared/loading-overlay'
import { PERMISSION_MAP, type RoleWithCount } from '@/lib/roles'

interface RoleDataTableProps {
  roles: RoleWithCount[]
  onEdit: (role: RoleWithCount) => void
  onDelete: (role: RoleWithCount) => void
  isLoading?: boolean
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
              <TableHead className="whitespace-nowrap">Name</TableHead>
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
                  <TableCell>
                    {role.permissions.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {role.permissions.map((perm) => (
                          <Badge key={perm} variant="secondary">
                            {PERMISSION_MAP[perm].label}
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <span className="text-sm italic text-muted-foreground">
                        No permissions
                      </span>
                    )}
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

      <div className="text-sm text-muted-foreground">
        {roles.length} {roles.length === 1 ? 'role' : 'roles'} total
      </div>
    </div>
  )
}
