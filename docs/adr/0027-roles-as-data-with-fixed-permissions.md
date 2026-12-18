# Club roles are stored as data with a fixed permission list in code

Meriksirat's flat `user.role` (`user`, `manager`, `admin`) cannot express the
club's permission structure: Quality & Technical members review albums, Internal
members approve publication, and other board roles manage equipment, bookings,
members or requests without all sharing the same gate. Hard-coding club
positions and departments as schema enums was also rejected because role names
and responsibilities change from board to board.

`admin` stays a system super-user (`user.role = 'admin'`) that passes every
check; existing admins are not migrated to a club post. `manager` is retired and
replaced by custom roles stored as data in two tables, keeping `isMember`,
`clearanceLevel`, `status` and `bannedAt` orthogonal
([ADR-0020](0020-member-status-separate-from-flamekeeper-state-and-ban.md)):

- `role`: `id`, unique `name`, and a set of permissions chosen from a fixed
  capability list defined in code.
- `user_role`: `(user_id, role_id)` join table so one member may hold several
  roles at once; effective permissions are the union of their assigned roles'
  permissions.

Permissions stay a fixed list in code because server functions, routes and cron
jobs check them directly, while admins choose which permissions each role holds
on an admin role-management screen (similar to `/admin/equipment/categories`)
and assign roles on `/admin/members/$userId`. The capability list covers both
what `manager` does today — replacing every `adminContext(['admin', 'manager'])`
call site — and the new request and album workflows:

- **Existing manager capabilities**: `canManageEquipment` (catalog and
  categories), `canManageBookings` (admin bookings and overrides),
  `canManageMembers` (member directory, clearance, status, Albums tab and
  exports), `canManageStorage` (album storage operations, flamekeepers, pool and
  buffer status) and `canManageSettings` (general settings, operating hours and
  minimum albums per semester).
- **Request and editorial capabilities**: `canManageRequests` (requests,
  assignments and deadlines), `canReviewAlbums` (album review queue),
  `canApprovePublication` (publication queue), `canReceiveWeeklyReport`
  (recipients of the Sunday weekly report and overdue deadline escalations,
  replacing hardcoded role names) and `canManageRoles` (creating, editing,
  deleting and assigning roles).

System-level operations remain strictly `admin`-only (`user.role = 'admin'`) and
are never delegated to custom roles: banning and unbanning users, club code
management, Telegram broadcasts, connecting or switching the buffer account,
changing the flamekeeper cap, sending test emails, removing missing-folder
albums and triggering `POST /api/admin/cron`.

Role and standing changes continue to post to `TELEGRAM_CLUB_CHANNEL_ID`
alongside actor and timestamp columns on rows rather than introducing an
`audit_log` table.
