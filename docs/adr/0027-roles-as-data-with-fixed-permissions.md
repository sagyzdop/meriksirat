# Club roles are stored as data with a fixed permission list in code

Meriksirat's flat `user.role` (`user`, `manager`, `admin`) cannot express the
club's permission structure: Quality & Technical members check album quality
(approving quality or requesting revisions), Internal members handle everything
else on the editorial and request side (managing requests, deciding website
listing, semester-minimum credit, co-author confirmation, and Telegram posting),
and other board roles manage equipment, bookings, members, albums or storage
without all sharing the same gate. Hard-coding club positions and departments as
schema enums was also rejected because role names and responsibilities change
from board to board.

`admin` stays a system super-user (`user.role = 'admin'`) that passes every
check; existing admins are not migrated to a club post. `manager` is retired:
the migration seeds a `Manager` role carrying the existing manager capabilities,
assigns it to current `user.role = 'manager'` accounts, and narrows `user.role`
to `'user' | 'admin'`, keeping `isMember`, `clearanceLevel`, `status` and
`bannedAt` orthogonal
([ADR-0020](0020-member-status-separate-from-flamekeeper-state-and-ban.md)).
Custom roles live in two tables:

- `role`: `id`, unique `name`, and a set of permissions chosen from a fixed
  capability list defined in code.
- `user_role`: `(user_id, role_id)` join table so one member may hold several
  roles at once; effective permissions are the union of their assigned roles'
  permissions.

Permissions stay a fixed list in code because server functions, routes and cron
jobs check them directly, while admins create, rename and delete roles and
choose their permissions on the admin-only **Roles** tab under Club Members
(`/admin/members/roles`, mirroring `/admin/equipment/categories`). Admins assign
roles inline via a multi-select popover in the **Roles** column on
`/admin/members` or on the dedicated **Roles** tab of `/admin/members/$userId`
(where the **Details** tab displays roles as read-only badges alongside
clearance and status).

Anyone who is `admin` or holds at least one admin-UI permission can enter
`/admin`; sidebar items and `/admin/dashboard` widgets and alerts filter by the
viewer's permissions. The capability list covers both what `manager` does today
— replacing every `adminContext(['admin', 'manager'])` call site — and the new
request and album workflows:

- **Existing manager capabilities** (seeded on the migrated `Manager` role):
  `canManageEquipment` (catalog and categories), `canManageBookings` (admin
  bookings and overrides), `canManageMembers` (member directory, clearance,
  status, birthdays, violations, Albums tab and member exports),
  `canManageAlbums` (album manager operations across any album: `/admin/albums`,
  metadata/photo edits, co-authors, immediate or scheduled deletion and album
  exports), `canManageStorage` (flamekeepers, pool, buffer status and
  offload/move-to-buffer operations) and `canManageSettings` (general settings,
  operating hours and minimum albums per semester).
- **Request and editorial capabilities**: `canManageRequests` (requests,
  photographers, deadlines, closing/reopening requests — including marking
  off-platform private shoots as counting toward semester totals — per
  [ADR-0030](0030-requests-are-closed-by-hand.md) and receiving overdue deadline
  escalations per [ADR-0029](0029-request-cron-steps-and-preview-trigger.md)),
  `canReviewAlbums` (Quality & Technical review queue: checking photo quality,
  approving quality or requesting revisions with feedback and deadline updates
  per [ADR-0028](0028-album-review-and-unlisted-listing-on-website.md)),
  `canApprovePublication` (Internal publish & credit queue: deciding website
  listing, semester-total counting, co-author confirmation, and posting listed
  albums to the public NU Image Telegram channel per
  [ADR-0028](0028-album-review-and-unlisted-listing-on-website.md))
  and `canReceiveWeeklyReport` (recipients of the Sunday weekly report,
  replacing hardcoded role names per
  [ADR-0029](0029-request-cron-steps-and-preview-trigger.md)).

System-level operations remain strictly `admin`-only (`user.role = 'admin'`) and
are never delegated to custom roles: managing roles (creating, renaming,
deleting and assigning roles, so non-admins cannot escalate their own
permissions), promoting or demoting `admin`, banning and unbanning users, club
code management, Telegram broadcasts, connecting or switching the buffer
account, changing the flamekeeper cap, sending test emails, removing
missing-folder albums and triggering `POST /api/admin/cron`.

Role and standing changes continue to post to `TELEGRAM_CLUB_CHANNEL_ID`
alongside actor and timestamp columns on rows rather than introducing an
`audit_log` table.
