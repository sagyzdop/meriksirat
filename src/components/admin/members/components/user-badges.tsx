import { Badge } from '@/components/ui/badge'
import type { AssignedRole } from '@/lib/roles'

export function RoleBadge({ role }: { role: string | null | undefined }) {
  if (!role) {
    return <span className="text-muted-foreground">—</span>
  }
  if (role === 'admin') {
    return <Badge variant="destructive">Admin</Badge>
  }
  return <Badge variant="outline">Member</Badge>
}

export function RoleBadges({
  role,
  roles,
}: {
  role: string | null | undefined
  roles?: readonly AssignedRole[] | null
}) {
  const isAdminUser = role === 'admin'
  const customRoles = roles ?? []

  if (!isAdminUser && customRoles.length === 0) {
    return <Badge variant="outline">Member</Badge>
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {isAdminUser && <Badge variant="destructive">Admin</Badge>}
      {customRoles.map((item) => (
        <Badge key={item.id} variant="secondary">
          {item.name}
        </Badge>
      ))}
    </div>
  )
}

export function StatusBadge({ status }: { status: string | null | undefined }) {
  const value = status || '—'
  if (value === '—') {
    return <span className="text-muted-foreground">—</span>
  }
  if (value === 'Active') {
    return (
      <Badge
        variant="outline"
        className="border-success/40 bg-success-subtle text-success"
      >
        {value}
      </Badge>
    )
  }
  if (value === 'Inactive') {
    return (
      <Badge
        variant="outline"
        className="border-warning/40 bg-warning-subtle text-warning"
      >
        {value}
      </Badge>
    )
  }
  return <Badge variant="outline">{value}</Badge>
}
