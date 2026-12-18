# Requests Bot & Club Workflow — Architecture Overview

> **Draft** — proposed for review in [#43](https://github.com/sagyzdop/meriksirat/issues/43), refining the data model and RBAC proposal from [#42](https://github.com/sagyzdop/meriksirat/issues/42) down to **2 new tables**.

Everything runs on Meriksirat's existing stack — TypeScript, TanStack Start,
Cloudflare Workers and D1 — with no Python service and no new frameworks.
Detailed decisions live in the draft ADRs linked from each section.

| ADR                                                                      | Decision                                                                                                                    |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| [ADR-0025](adr/0025-two-telegram-bots-sharing-worker-and-d1.md)          | Two Telegram bots on one Worker, shared Bot API client, group `Take` concurrency, inline swaps, `app_state` cross-bot relay |
| [ADR-0026](adr/0026-customers-are-telegram-contacts-not-user-rows.md)    | Customers stored on `photo_request` (no synthetic `user` rows); partial unique `user.telegram_chat_id`                      |
| [ADR-0027](adr/0027-permissions-derived-from-position-and-department.md) | Retire `user.role`; derive RBAC from `position` + `department` and migrate existing users                                   |
| [ADR-0028](adr/0028-album-review-and-unlisted-listing-on-website.md)     | Website album submission, Q&T + Internal manual publication gates, UI-only unlisted default (amends ADR-0005)               |
| [ADR-0029](adr/0029-request-cron-steps-and-preview-trigger.md)           | Request reminders and weekly report in the existing hourly Cron Trigger + preview trigger                                   |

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
  relay back to the customer bot, inline peer photographer replacements,
  assignment list, and outbound notifications (deadline reminders,
  review/revision alerts, publication ready notices, Sunday weekly reports).
- **Shared layer**: `src/lib/telegram/api.ts` (extended `TelegramAPI` taking any
  bot token), `src/lib/telegram/webhook.ts` (secret verification + per-chat rate
  limit), `src/lib/telegram/session.ts` (parameterized `app_state` key prefix:
  `session:{chatId}` vs `customer-session:{chatId}`), and
  `src/lib/telegram/relay.ts` (cross-bot text/media relay via expiring
  `app_state` keys `msg-route:*`).

---

## 2. Proposed Secrets, Env Vars & Rate Limits

| Name                               | Kind                                 | Used by                                                            |
| ---------------------------------- | ------------------------------------ | ------------------------------------------------------------------ |
| `TELEGRAM_MEMBER_BOT_TOKEN`        | Secret (existing)                    | Member bot outbound + webhook                                      |
| `TELEGRAM_MEMBER_WEBHOOK_SECRET`   | Secret (existing)                    | `POST /api/telegram`                                               |
| `TELEGRAM_MEMBER_BOT_USERNAME`     | Var (existing)                       | Deep links (`MerikSiratBot` / `MerikSiratTestBot`)                 |
| `TELEGRAM_CLUB_CHANNEL_ID`         | Secret/Var (existing)                | Equipment, album, role & request audit channel                     |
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

| Route                                            | Gate (`getClubPermissions`)                                        | Purpose                                                                                                                                                                                                      |
| ------------------------------------------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/albums/$albumId` (extended)                    | Album owner / co-author                                            | Link album to an assigned request (or independent), set optional spoiler caption, submit/resubmit for Q&T review, view feedback                                                                              |
| `/albums` (extended)                             | Public                                                             | UI filter defaults to `reviewStatus = 'published'` (unlisted drafts stay open via direct link; no backend access gate)                                                                                       |
| `/assignments`                                   | `canUseMemberFeatures`                                             | Photographer's "My assignments" (upcoming, awaiting album, history) + inline peer replacement status                                                                                                         |
| `/stats` (or tab under `/account`)               | `canUseMemberFeatures`                                             | Computed semester minimum progress (`3` regular / `1` grad year via `user.graduationDate`, `0` in Summer), deadline stats, semester albums, club leaderboard                                                 |
| `/reviews` (or `/admin/reviews`)                 | `canReviewAlbums` (outside Board Area guard)                       | Q&T album review queue: inspect photos in-place, approve or request revision with feedback                                                                                                                   |
| `/publications` (or `/admin/publications`)       | `canApprovePublication` (outside Board Area guard)                 | Internal publication queue: approve unassigned co-authors, decide `minimumEligible`, copy generated HTML post, mark published                                                                                |
| `/admin/requests` & `/admin/requests/$requestId` | `canAccessBoardArea` (or `canApprovePublication` for Internal ops) | Filter/inspect requests, reassign/replace photographers, extend deadlines, cancel                                                                                                                            |
| `/admin/deadlines`                               | `canAccessBoardArea`                                               | All / 1–3d / due-today / overdue view, extend deadline, send manual reminder                                                                                                                                 |
| `/admin/reports` (or `/admin/dashboard` tab)     | `canAccessBoardArea` / `canConfigureSystem`                        | Weekly report viewer + manual send, member minimum progress table, CSV exports with semester presets + custom `From`/`To` date picker (applications, albums, deadlines, minimums, members; `.xlsx` deferred) |
| `/admin/members` (extended)                      | `canAccessBoardArea`; role edits: `canManageRoles`                 | Edit `position` + `department` (replacing `role`), active/former tabs                                                                                                                                        |

### Server & query modules (`src/lib/`)

| Module                                                       |     Client-safe top level?     | Owns                                                                                                                              |
| ------------------------------------------------------------ | :----------------------------: | --------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/access/access-rules.ts` (extended)                  |              Yes               | `getClubPermissions(user)` alongside `getAccessRules(user)`                                                                       |
| `src/lib/admin/server.ts` (extended)                         |        No (worker-only)        | `requirePermission(capability)` replacing `adminContext(roles)`                                                                   |
| `src/lib/requests/semesters.ts`                              |              Yes               | Pure date-bucket semester windows (`Spring`/`Summer`/`Fall`) and fixed `3`/`1`/`0` minimum calculation from `user.graduationDate` |
| `src/lib/requests/{types,queries,functions}.ts`              | Yes (lazy imports in handlers) | Request/assignment/swap Zod schemas, TanStack Query factories, server functions                                                   |
| `src/lib/requests/{server,take,lifecycle,cron}.ts`           |        No (worker-only)        | Conditional `Take`, inline swap resolution, status derivation, cancellation, deadline reminder cron step                          |
| `src/lib/reports/{types,queries,functions}.ts`               | Yes (lazy imports in handlers) | Member stats, leaderboard, minimum progress, and date-range CSV export server functions                                           |
| `src/lib/reports/{server,weekly-report}.ts`                  |        No (worker-only)        | Stats/export queries and Sunday weekly digest cron step                                                                           |
| `src/lib/telegram/{api,webhook,relay,session}.ts`            |        No (worker-only)        | Shared Bot API client, webhook guard, `app_state` cross-bot message relay, D1 sessions                                            |
| `src/lib/telegram/customer/*`                                |        No (worker-only)        | Customer bot menu, 7-step form, my applications, cancel, contact relay                                                            |
| `src/lib/telegram/member/*` (alongside existing `commands/`) |        No (worker-only)        | Group `Take` handler, group reply relay, assignments & peer replacement callbacks                                                 |

---

## 4. Optimized Data Model (2 New Tables + 3 Extended Tables)

Refines the initial 7-table proposal in [#42](https://github.com/sagyzdop/meriksirat/issues/42) down to **2 new tables** (`photo_request`, `request_assignment`) while preserving every confirmed feature.

### New tables (2)

- **`photo_request`**: `id`, `customerTelegramChatId` (`NOT NULL`, indexed), `customerTelegramUsername`, `customerName`, `customerUserId` (nullable FK -> `user.id`, `onDelete: 'set null'`), `eventName`, `organization`, `eventDate`, `eventTime`, `location`, `photographersNeeded`, `reward`, `defaultDeadline`, `status` (`pending` | `partially_taken` | `taken` | `submitted` | `revision_required` | `quality_approved` | `published` | `cancelled`), `groupChatId`, `groupMessageId`, `cancelledAt`, `cancelledBy`, `createdAt`, `updatedAt`. Indexed on `(customerTelegramChatId)`, `(status)`, and `(groupChatId, groupMessageId)`.
- **`request_assignment`**: `id`, `requestId` (FK -> `photo_request.id`, `onDelete: 'cascade'`), `photographerUserId` (FK -> `user.id`), `status` (`assigned` | `replaced` | `cancelled`), `deadline` (nullable override of `photo_request.defaultDeadline`), `assignedAt`, inline pending swap (`replacementToUserId` nullable FK -> `user.id`, `replacementRequestedAt`), and 4 idempotent reminder stamps (`reminder3dSentAt`, `reminderDueDaySentAt`, `reminderOverdueSentAt`, `overdueInternalNotifiedAt`). Indexed with partial `UNIQUE(request_id, photographer_user_id) WHERE status = 'assigned'`, `(photographerUserId, status)`, and partial `(replacementToUserId) WHERE replacement_to_user_id IS NOT NULL`.

### Extended existing tables (3)

- **`user`**: add nullable `position` (`president` | `vice_president` | `head` | `member`) and `department` (`quality` | `internal` | `external` | `pr` | `hr` | `event`); retire flat `role`; add partial unique index `ON user(telegram_chat_id) WHERE telegram_chat_id IS NOT NULL`. Reuse existing `graduationDate`, `isMember`, `status`, `bannedAt`, and `clearanceLevel`.
- **`album`**: add `requestId` (nullable FK -> `photo_request.id`, `onDelete: 'set null'`), `reviewStatus` (`draft` | `awaiting_review` | `revision_required` | `approved` | `published`; default `'draft'`, existing rows backfilled to `'published'`), `caption`, `firstSubmittedAt`, `lastSubmittedAt`, `reviewFeedback`, `approvedBy`, `approvedAt`, `publishedBy`, `publishedAt`. Add partial index `ON album(created_at, id) WHERE deleted_at IS NULL AND review_status = 'published'`, plus indexes on `requestId` and `reviewStatus`.
- **`album_member`**: backfill a row for every existing `album.ownerUserId` so all authors share one uniform eligibility row; add `coAuthorApproved` (bool, default `true`) and `minimumEligible` (nullable bool). (`album.publishedBy` / `publishedAt` already records who confirmed eligibility at publication.)

### Reused `app_state` keys (0 new tables)

- `session:{chatId}` / `customer-session:{chatId}` (1h TTL) — bot FSM sessions
- `msg-route:{member|customer}:{chatId}:{messageId}` -> `{ requestId }` (90d TTL) — cross-bot reply routing
- `weekly-report:{weekStart}:{userId}` (30d TTL) — weekly digest idempotency

### ERD

```mermaid
erDiagram
    user ||--o{ photo_request : "submits (optional)"
    photo_request ||--o{ request_assignment : has
    user ||--o{ request_assignment : assigned
    photo_request ||--o{ album : "fulfilled by"
    album ||--o{ album_member : "authored by"
    user ||--o{ album_member : authors

    user {
        text id PK
        text email UK
        text telegramChatId UK
        text graduationDate
        bool isMember
        text position
        text department
        text status
        ts bannedAt
    }

    photo_request {
        int id PK
        text customerTelegramChatId
        text customerUserId FK
        text eventName
        ts eventDate
        int photographersNeeded
        ts defaultDeadline
        text status
        text groupChatId
        text groupMessageId
        ts cancelledAt
        text cancelledBy
    }

    request_assignment {
        int id PK
        int requestId FK
        text photographerUserId FK
        text status
        ts deadline
        ts assignedAt
        text replacementToUserId FK
        ts replacementRequestedAt
        ts reminder3dSentAt
        ts reminderDueDaySentAt
        ts reminderOverdueSentAt
        ts overdueInternalNotifiedAt
    }

    album {
        text id PK
        text ownerUserId FK
        int requestId FK
        text title
        ts eventDate
        text reviewStatus
        text caption
        ts firstSubmittedAt
        ts lastSubmittedAt
        text reviewFeedback
        text approvedBy FK
        ts approvedAt
        text publishedBy FK
        ts publishedAt
    }

    album_member {
        text id PK
        text albumId FK
        text userId FK
        bool coAuthorApproved
        bool minimumEligible
    }
```

### Tables intentionally omitted (vs. #42 draft)

| Omitted table            | Why it's unnecessary                                                                                                                  | How the feature still works                                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `semester`               | Semesters are fixed date buckets (`Spring`, `Summer`, `Fall`) and nothing holds a FK to them; queries filter directly on `eventDate`. | Pure TS helper in `src/lib/requests/semesters.ts` for live stats/leaderboard + `From`/`To` date picker on CSV exports.                |
| `member_minimum`         | Minimums follow a fixed club rule (`3` regular, `1` graduating year, `0` Summer) and `user.graduationDate` already exists.            | Computed from `user.graduationDate` + semester rule; a sparse override table can be added later if ad-hoc exemptions are ever needed. |
| `assignment_replacement` | An assignment can have at most one pending swap at a time; declined/cancelled attempts don't need an archive table.                   | Inline `replacementToUserId` + `replacementRequestedAt` on `request_assignment` enforces one pending swap and resolves atomically.    |
| `request_message`        | Telegram already stores the full chat history in the club group and customer DM; D1 only needs a reply-routing pointer.               | Expiring `app_state` keys (`msg-route:*`, 90d TTL) provide O(1) cross-bot reply routing with automatic cleanup.                       |
| `audit_log`              | Meriksirat has no audit tables today and already logs operational events to `TELEGRAM_CLUB_CHANNEL_ID`.                               | Actor/timestamp columns on rows (`approvedBy`, `publishedBy`, `cancelledBy`, `bannedBy`) + Telegram club audit channel posts.         |

---

## 5. Cron Placement & Budgets

No new Cron Triggers are added to `wrangler.jsonc`. New steps are registered in
`src/lib/cron/schedule.ts` and `server.ts`, using `Asia/Almaty` via
`src/lib/club-time.ts` ([ADR-0029](adr/0029-request-cron-steps-and-preview-trigger.md)):

| Trigger       | Existing steps                                                                                                    | Added steps                                                                       | Idempotency & budget                                                                                                                                        |
| ------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `*/5 * * * *` | Booking no-show, overdue, reminders                                                                               | _(none)_                                                                          | Unchanged (40 subrequests)                                                                                                                                  |
| `0 * * * *`   | Flamekeeper health, pool, drain, bans, album deletion, buffer usage, buffer switch, `reconcileAlbums`, bot config | `sendRequestDeadlineReminders`, `sendWeeklyReport` (**before** `reconcileAlbums`) | `request_assignment.*_sent_at` + `app_state` `weekly-report:{weekStart}:{userId}`; capped via `budget.sub(10)` so flamekeeper/buffer jobs are never starved |
| `0 3 * * *`   | `graduateFlamekeepers`                                                                                            | _(none)_                                                                          | Unchanged (semesters are computed in code; no `maintainSemesters` step needed)                                                                              |

On `dev.nuimg.sagyzdop.com` (where Workers Previews run no Cron Triggers),
executives trigger any step on demand via `POST /api/admin/cron`.
