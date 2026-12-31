# Request cron jobs reuse the hourly trigger with an admin-only preview route

Rather than adding new Cron Triggers or running a polling loop, request
background jobs plug into the existing hourly (`0 * * * *`) trigger in
`src/lib/cron/schedule.ts` and `server.ts`, evaluated in Almaty time
(`src/lib/club-time.ts`) with the old bot's hardcoded `2027` cutoff removed. The
`*/5 * * * *` and daily (`0 3 * * *`) triggers remain unchanged.

There are no `semester` or `member_minimum` tables and no `maintainSemesters`
cron step. Semesters come from one pure Almaty-time helper
(`src/lib/requests/semesters.ts`): **Spring** is Jan 1 – May 31, **Summer** is
Jun 1 – Jul 31 and **Fall** is Aug 1 – Dec 31. An album counts in the semester
its `event_date` falls in if it is approved and marked as counting by Internal
([ADR-0028](0028-album-review-and-unlisted-listing-on-website.md)), listed or not.
Every author counts equally (confirmed co-authors included, with no
graduating-year exception). As a fallback for private request shoots delivered
outside Meriksirat, a completed `photo_request` marked as counting by Internal
([ADR-0030](0030-requests-are-closed-by-hand.md)) also counts in the semester of
its `event_date` for each assigned photographer who does not already have a
counting album linked to that request (preventing double-counting). Lost albums
and scheduled deletions still count, because their row stays; an album removed
with the Delete album button does not. The total is
counted when shown and never stored. The minimum is one setting in Settings >
Members ("Minimum albums per semester"; `0` disables it). One shared count query
drives the **Albums** tab on `/admin/members` (one row per member including zero-album members, semester
picker and custom date range, Active/Inactive/Alumni filter, Fall/Spring-only
**Below minimum** toggle, request vs. self-initiative split, last album date and
CSV export), the matching **Albums** tab on `/admin/members/$userId` (semester
picker, Review column and filter, Owner/Co-author column and semester summary),
member stats, the leaderboard and the weekly report.

The hourly trigger adds `sendRequestDeadlineReminders` (3 days before at 12:00,
due day at 12:00 and overdue next day at 09:00 to the assigned photographer,
plus overdue alerts to users with `canManageRequests`) and
`sendWeeklyReport` (Sundays at or after 21:00 to users with
`canReceiveWeeklyReport`, never to hardcoded position names). Both run before
`reconcileAlbums` so its leftover-budget sweep does not starve them, and
reminders cap themselves via `budget.sub(10)` so bursts never starve flamekeeper
or buffer maintenance. A photographer's reminders stop once they submit a linked
album they author, or once the request is closed. If the album is sent back for
revision they start again, against a deadline the reviewer sets (3 days ahead by
default if the old one has passed). Idempotency uses per-photographer `*_sent_at`
columns (matching `booking.*_sent_at`, cleared on deadline extensions and on
revision requests) and `app_state` key `weekly-report:{weekStart}:{userId}`
([ADR-0022](0022-caches-and-flow-state-in-d1.md)).

Because Cloudflare Workers Previews get no Cron Triggers, `POST /api/admin/cron`
allows an admin (`user.role = 'admin'`) to run any registered cron step on
demand with a fresh `createBudget()` on `dev.nuimg.sagyzdop.com`. The route
refuses every request in production.
