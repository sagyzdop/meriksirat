# Request cron jobs reuse existing triggers with a preview trigger endpoint

> **Draft** — proposed for review in [#43](https://github.com/sagyzdop/meriksirat/issues/43).

Rather than adding new Cron Triggers or running a polling loop, request
background jobs plug into the existing hourly (`0 * * * *`) and daily
(`0 3 * * *`) triggers in `src/lib/cron/schedule.ts` and `server.ts`, evaluated
in Almaty time (`src/lib/club-time.ts`) with the old bot's hardcoded `2027`
cutoff removed.

The hourly trigger gains `sendRequestDeadlineReminders` (3 days before at 12:00,
due day at 12:00, and overdue next day at 09:00 to the photographer and Internal)
and `sendWeeklyReport` (Sundays at or after 21:00 to President, VP and Head of
Internal). Both run before `reconcileAlbums` so they are not starved by its
leftover-budget sweep, and reminders cap themselves to a `budget.sub(10)` slice
so bursts never starve flamekeeper or buffer maintenance. Idempotency uses
per-assignment `*_sent_at` columns (matching `booking.*_sent_at`, cleared on
deadline extensions) and `app_state` key `weekly-report:{weekStart}:{userId}`
([ADR-0022](0022-caches-and-flow-state-in-d1.md)). The daily trigger gains
`maintainSemesters`, ensuring `Spring`/`Summer`/`Fall` rows exist for the
current and next two years.

Because Cloudflare Workers Previews get no Cron Triggers, an executive-only
`POST /api/admin/cron` route invokes the same step functions with a fresh
`createBudget()` so cron flows can be exercised on `dev.nuimg.sagyzdop.com`.
