import { Badge } from '@/components/ui/badge'

const formatRole = (role: string | null | undefined) => {
  if (!role) return '—'
  if (role === 'user') return 'Member'
  return role.charAt(0).toUpperCase() + role.slice(1)
}

export function RoleBadge({ role }: { role: string | null | undefined }) {
  const label = formatRole(role)
  if (label === '—') {
    return <span className="text-muted-foreground">—</span>
  }
  if (role === 'admin') {
    return <Badge variant="destructive">{label}</Badge>
  }
  if (role === 'manager') {
    return (
      <Badge
        variant="outline"
        className="border-warning/40 bg-warning-subtle text-warning"
      >
        {label}
      </Badge>
    )
  }
  return <Badge variant="outline">{label}</Badge>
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
