# Requests Bot & Club Workflow — Architecture Overview

> **Draft** — proposed for review in [#43](https://github.com/sagyzdop/meriksirat/issues/43), building on the data model and RBAC proposal in [#42](https://github.com/sagyzdop/meriksirat/issues/42).

Everything runs on Meriksirat's existing stack — TypeScript, TanStack Start,
Cloudflare Workers and D1 — with no Python service and no new frameworks.
Detailed decisions live in the draft ADRs linked from each section.

| ADR                                                                      | Decision                                                                                                      |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| [ADR-0025](adr/0025-two-telegram-bots-sharing-worker-and-d1.md)          | Two Telegram bots on one Worker, shared Bot API client, group `Take` concurrency, cross-bot relay             |
| [ADR-0026](adr/0026-customers-are-telegram-contacts-not-user-rows.md)    | Customers stored on `photo_request` (no synthetic `user` rows); partial unique `user.telegram_chat_id`        |
| [ADR-0027](adr/0027-permissions-derived-from-position-and-department.md) | Retire `user.role`; derive RBAC from `position` + `department` and migrate existing users                     |
| [ADR-0028](adr/0028-album-review-and-unlisted-listing-on-website.md)     | Website album submission, Q&T + Internal manual publication gates, UI-only unlisted default (amends ADR-0005) |
| [ADR-0029](adr/0029-request-cron-steps-and-preview-trigger.md)           | Request reminders, weekly report and semester maintenance in existing Cron Triggers + preview trigger         |

---

## 1. Two Bots on Cloudflare Workers

```mermaid
flowchart LR
    Client["Client (any Telegram user)"] <-->|"DM"| CBot["Customer Bot\nPOST /api/telegram-customer"]
    CBot <--> D1[("D1 + app_state")]
    MBot["Member Bot\nPOST /api/telegram"] <--> D1
    MBot <-->|"Request card + Take + replies"| Group["Applications Group\nTELEGRAM_APPLICATIONS_CHAT_ID"]
    MBot <-->|"Assignments, swaps, reminders"| Member["Club Member (DM)"]
    Web["Meriksirat Website\n(TanStack Start)"] <--> D1
    Web -->|"Submit / review / publish alerts"| MBot
    Web -->|"Status / cancel updates"| CBot
```

- **Customer bot** (`POST /api/telegram-customer`): 7-step photography request
  form (default deadline = event date + 14 days), paginated "My applications"
  with self-cancel before `published`, and `Contact NU Image` two-way relay.
  Identical menu for external clients and club members.
- **Member bot** (`POST /api/telegram`, extended): keeps equipment bookings
  unchanged; adds `callback_query` support (private + applications group),
  group `Take` button with overbooking-safe conditional D1 `INSERT`, group reply
  relay back to the customer bot, peer photographer replacements, assignment
  list, and outbound notifications (deadline reminders, review/revision alerts,
  publication ready notices, Sunday weekly reports).
- **Shared layer**: `src/lib/telegram/api.ts` (extended `TelegramAPI` taking any
  bot token), `src/lib/telegram/webhook.ts` (secret verification + per-chat rate
  limit), `src/lib/telegram/session.ts` (parameterized `app_state` key prefix:
  `session:{chatId}` vs `customer-session:{chatId}`), and
  `src/lib/telegram/relay.ts` (cross-bot text/media relay via `request_message`).

---

## 2. Proposed Secrets, Env Vars & Rate Limits

| Name                               | Kind                                 | Used by                                                            |
| ---------------------------------- | ------------------------------------ | ------------------------------------------------------------------ |
| `TELEGRAM_MEMBER_BOT_TOKEN`        | Secret (existing)                    | Member bot outbound + webhook                                      |
| `TELEGRAM_MEMBER_WEBHOOK_SECRET`   | Secret (existing)                    | `POST /api/telegram`                                               |
| `TELEGRAM_MEMBER_BOT_USERNAME`     | Var (existing)                       | Deep links (`MerikSiratBot` / `MerikSiratTestBot`)                 |
| `TELEGRAM_CLUB_CHANNEL_ID`         | Secret/Var (existing)                | Equipment/album audit channel                                      |
| `TELEGRAM_APPLICATIONS_CHAT_ID`    | Secret/Var (**new**)                 | Club group where request cards + `Take` + client relays are posted |
| `TELEGRAM_CUSTOMER_BOT_TOKEN`      | Secret (**new**, already on Preview) | Customer bot outbound + webhook                                    |
| `TELEGRAM_CUSTOMER_WEBHOOK_SECRET` | Secret (**new**, already on Preview) | `POST /api/telegram-customer`                                      |
| `TELEGRAM_CUSTOMER_BOT_USERNAME`   | Var (already on Preview)             | `NUimageBot` (prod) / `NUimageTestBot` (preview)                   |
| `rl_telegram_customer_webhook`     | Rate limit binding (**new**, 30/60s) | Per-chat rate limit on `POST /api/telegram-customer`               |

_(Webhook setup: `/api/telegram` is already pointed at `@MerikSiratTestBot` on
`dev.nuimg.sagyzdop.com`. Once `/api/telegram-customer` lands, ask `@sagyzdop`
to register the webhook for `@NUimageTestBot`.)_

---

## 3. Proposed Routes & Module Layout

Follows `AGENTS.md`: `src/routes/` files are thin page constructors passing props
to `Page` components in `src/components/`, and browser-reachable `createServerFn`
modules keep all worker-only imports (`cloudflare:workers`, `@/db`, `drizzle-orm`,
`@/lib/auth/*`) dynamically imported inside handlers. Modules only imported from
`src/routes/api/*` or `src/lib/telegram/*` may use top-level worker imports.

### API routes (`src/routes/api/`)

| Route                                 | Purpose                                                                                       |
| ------------------------------------- | --------------------------------------------------------------------------------------------- |
| `src/routes/api/telegram.ts`          | Existing member bot webhook (extended for `callback_query` + `TELEGRAM_APPLICATIONS_CHAT_ID`) |
| `src/routes/api/telegram-customer.ts` | New customer bot webhook                                                                      |
| `src/routes/api/admin/cron.ts`        | Executive-only (`hasFullAdminAccess`) trigger for running cron steps on Preview deployments   |

### Website routes (`src/routes/_authenticated/` -> `src/components/`)

| Route                                            | Gate (`getClubPermissions`)                                                | Purpose                                                                                                                         |
| ------------------------------------------------ | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `/albums/$albumId` (extended)                    | Album owner / co-author                                                    | Link album to an assigned request (or independent), set optional spoiler caption, submit/resubmit for Q&T review, view feedback |
| `/albums` (extended)                             | Public                                                                     | UI filter defaults to `reviewStatus = 'published'` (unlisted drafts stay open via direct link; no backend access gate)          |
| `/assignments`                                   | `canUseMemberFeatures`                                                     | Photographer's "My assignments" (upcoming, awaiting album, history) + peer replacement status                                   |
| `/stats` (or tab under `/account`)               | `canUseMemberFeatures`                                                     | Personal semester minimum progress, deadline stats, semester albums, club leaderboard                                           |
| `/reviews` (or `/admin/reviews`)                 | `canReviewAlbums` (outside Board Area guard)                               | Q&T album review queue: inspect photos in-place, approve or request revision with feedback                                      |
| `/publications` (or `/admin/publications`)       | `canApprovePublication` (outside Board Area guard)                         | Internal publication queue: approve unassigned co-authors, decide `minimumEligible`, copy generated HTML post, mark published   |
| `/admin/requests` & `/admin/requests/$requestId` | `canAccessBoardArea` (or `canApprovePublication` for Internal ops)         | Filter/inspect requests, reassign/replace photographers, extend deadlines, cancel, view audit log & relayed messages            |
| `/admin/deadlines`                               | `canAccessBoardArea`                                                       | All / 1–3d / due-today / overdue view, extend deadline, send manual reminder                                                    |
| `/admin/semesters` & `/admin/minimums`           | View: `canAccessBoardArea`; Edit boundaries/defaults: `canConfigureSystem` | Semester date/minimum settings, per-member minimum overrides, progress tables                                                   |
| `/admin/reports` (or `/admin/dashboard` tab)     | `canAccessBoardArea` / `canConfigureSystem`                                | Weekly report viewer + manual send, CSV exports (applications, albums, deadlines, minimums, members, history; `.xlsx` deferred) |
| `/admin/members` (extended)                      | `canAccessBoardArea`; role edits: `canManageRoles`                         | Edit `position` + `department` (replacing `role`), active/former tabs, membership `audit_log`                                   |

### Server & query modules (`src/lib/`)

| Module                                                       |     Client-safe top level?     | Owns                                                                                   |
| ------------------------------------------------------------ | :----------------------------: | -------------------------------------------------------------------------------------- |
| `src/lib/access/access-rules.ts` (extended)                  |              Yes               | `getClubPermissions(user)` alongside `getAccessRules(user)`                            |
| `src/lib/admin/server.ts` (extended)                         |        No (worker-only)        | `requirePermission(capability)` replacing `adminContext(roles)`                        |
| `src/lib/requests/{types,queries,functions}.ts`              | Yes (lazy imports in handlers) | Request/assignment/replacement Zod schemas, TanStack Query factories, server functions |
| `src/lib/requests/{server,take,lifecycle,cron}.ts`           |        No (worker-only)        | Conditional `Take`, status derivation, cancellation, deadline reminder cron step       |
| `src/lib/semesters/{types,queries,functions}.ts`             | Yes (lazy imports in handlers) | Semester, minimum progress, stats, leaderboard, CSV export server functions            |
| `src/lib/semesters/{server,cron,weekly-report}.ts`           |        No (worker-only)        | Semester auto-creation, minimum calculations, Sunday weekly digest                     |
| `src/lib/audit/server.ts`                                    |        No (worker-only)        | Unified `audit_log` batch writer                                                       |
| `src/lib/telegram/{api,webhook,relay,session}.ts`            |        No (worker-only)        | Shared Bot API client, webhook guard, cross-bot message relay, D1 sessions             |
| `src/lib/telegram/customer/*`                                |        No (worker-only)        | Customer bot menu, 7-step form, my applications, cancel, contact relay                 |
| `src/lib/telegram/member/*` (alongside existing `commands/`) |        No (worker-only)        | Group `Take` handler, group reply relay, assignments & peer replacement callbacks      |

---

## 4. Data Model Summary (#42)

Full table definitions, ERD and 19-table SQLite migration mapping live in
[#42](https://github.com/sagyzdop/meriksirat/issues/42) and
[ADR-0026](adr/0026-customers-are-telegram-contacts-not-user-rows.md)–[ADR-0028](adr/0028-album-review-and-unlisted-listing-on-website.md):

- **Extended (3)**: `user` (`position`, `department`, unique `telegram_chat_id`),
  `album` (`request_id`, `review_status`, `caption`, submission/review/publication
  fields, published partial index), `album_member` (owner row included,
  `co_author_approved`, `minimum_eligible` fields).
- **New (7)**: `photo_request`, `request_assignment` (with 4 reminder
  `*_sent_at` columns), `assignment_replacement`, `semester`, `member_minimum`,
  `request_message`, `audit_log` (replaces all 6 old `*_history` tables).
- **Reused**: `app_state` holds both bots' FSM sessions (`session:{chatId}`,
  `customer-session:{chatId}`) and per-recipient weekly report markers
  (`weekly-report:{weekStart}:{userId}`).

---

## 5. Cron Placement & Budgets

No new Cron Triggers are added to `wrangler.jsonc`. New steps are registered in
`src/lib/cron/schedule.ts` and `server.ts`, using `Asia/Almaty` via
`src/lib/club-time.ts` ([ADR-0029](adr/0029-request-cron-steps-and-preview-trigger.md)):

| Trigger       | Existing steps                                                                                                    | Added steps                                                                       | Idempotency & budget                                                                                                                                        |
| ------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `*/5 * * * *` | Booking no-show, overdue, reminders                                                                               | _(none)_                                                                          | Unchanged (40 subrequests)                                                                                                                                  |
| `0 * * * *`   | Flamekeeper health, pool, drain, bans, album deletion, buffer usage, buffer switch, `reconcileAlbums`, bot config | `sendRequestDeadlineReminders`, `sendWeeklyReport` (**before** `reconcileAlbums`) | `request_assignment.*_sent_at` + `app_state` `weekly-report:{weekStart}:{userId}`; capped via `budget.sub(10)` so flamekeeper/buffer jobs are never starved |
| `0 3 * * *`   | `graduateFlamekeepers`                                                                                            | `maintainSemesters`                                                               | `INSERT OR IGNORE` on `semester(year, type)`; no `2027` cutoff; 0 outside requests on normal days                                                           |

On `dev.nuimg.sagyzdop.com` (where Workers Previews run no Cron Triggers),
executives trigger any step on demand via `POST /api/admin/cron`.
