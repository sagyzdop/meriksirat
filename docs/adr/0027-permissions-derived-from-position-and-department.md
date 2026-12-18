# Club permissions are derived from position and department

> **Draft** — proposed for review in [#43](https://github.com/sagyzdop/meriksirat/issues/43).

Meriksirat's flat `user.role` (`user`, `manager`, `admin`) cannot express the
club's two-dimensional permission matrix
([#42](https://github.com/sagyzdop/meriksirat/issues/42)): Quality & Technical
and Internal members hold review or publication gates without Board Area access,
while other department heads (External, PR, HR, Event) hold Board Area access
without those gates. Keeping a second 12-role enum would split authorization.

`user.role` is retired and replaced on `user` by two nullable columns, keeping
`isMember`, `clearanceLevel`, `status` and `bannedAt` orthogonal
([ADR-0020](0020-member-status-separate-from-flamekeeper-state-and-ban.md)):
`position` (`president`, `vice_president`, `head`, `member`) and `department`
(`quality`, `internal`, `external`, `pr`, `hr`, `event`). One pure helper,
`getClubPermissions(user)` in `src/lib/access/access-rules.ts`, derives all
capabilities — executives (`president` / `vice_president`) hold full admin,
role and system access; executives and `head`s access the Board Area; `quality`
reviews albums; `internal` approves publication. Because non-head Q&T and
Internal members lack Board Area access, the review and publication queues are
gated directly by their department capability.

One idempotent migration converts existing rows before dropping `user.role`:
`admin` -> `vice_president` (with the designated President set to `president`),
`manager` -> `head` with `department = NULL` (preserving existing manager tools
without granting Q&T or Internal gates prematurely), active `user` members ->
`member`, and non-members -> `NULL`. Role and standing changes post to the
existing Telegram club audit channel (`TELEGRAM_CLUB_CHANNEL_ID`) alongside
existing actor/timestamp columns rather than adding an `audit_log` table or
SQLite triggers.
