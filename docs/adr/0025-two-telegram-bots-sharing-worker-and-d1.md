# Two Telegram bots share one Worker, D1 database and Bot API client

Photography requests move from the standalone Python polling bot to the existing
Cloudflare Worker ([ADR-0001](0001-run-on-cloudflare-workers.md)) as two
webhooks: a new **customer bot** (`POST /api/telegram-customer`, replacing
LivegramBot on `@NUimageBot` / `@NUimageTestBot`) for submitting, viewing,
cancelling and discussing requests, and the existing **member bot**
(`POST /api/telegram` on `@MerikSiratBot` / `@MerikSiratTestBot`) extended for
the applications group, `Take` callbacks, assignments, swaps and notifications.
Board work moves to the website. Splitting the bots gives every Telegram user —
including club members — the same client menu without mixing external and
internal commands.

Both webhooks share one `TelegramAPI` client (`src/lib/telegram/api.ts`), one
fail-closed secret and per-chat rate-limit guard (`src/lib/telegram/webhook.ts`,
backed by `rl_telegram_webhook` and `rl_telegram_customer_webhook`), and
parameterized `app_state` conversation sessions (`session:{chatId}` and
`customer-session:{chatId}`, 1-hour TTL,
[ADR-0022](0022-caches-and-flow-state-in-d1.md)).

The member bot keeps Telegram's default group privacy mode enabled. In
`TELEGRAM_APPLICATIONS_CHAT_ID`, Telegram delivers only replies to the bot's own
messages (request cards and relayed client messages) and `callback_query` taps
on its inline buttons, never general group chat; any other non-private message
that reaches `/api/telegram` is dropped before rate-limiting or D1 access.

`photo_request` stores only `cancelled_at` and `cancelled_by`; its status
(`pending`, `partially_taken`, `taken`, `submitted`, `revision_required`,
`quality_approved`, `published`, `cancelled`) is always derived from
`cancelled_at`, active assignments and linked albums' `review_status`
([ADR-0006](0006-parent-status-derived-from-items.md),
`src/lib/requests/status.ts`). Pressing `Take` on a request card runs a
conditional D1 `INSERT` into `request_assignment` guarded by the active
assignment count and a partial unique index
`UNIQUE(request_id, photographer_user_id) WHERE status = 'assigned'`, so
concurrent taps across isolates cannot overbook while still allowing a
previously replaced photographer to be assigned back later. Only linked, active,
unbanned club members (`isMember && status === 'Active' && !bannedAt`) may take
a request. Peer swap offers stay inline on `request_assignment`
(`replacement_to_user_id`, `replacement_requested_at`) rather than in a separate
table, enforcing at most one pending swap per assignment.

Because Telegram forbids forwarding or copying messages across two different
bots, two-way customer ↔ club messaging (`src/lib/telegram/relay.ts`) relays
through the Worker using expiring `app_state` keys
(`msg-route:{member|customer}:{chatId}:{messageId}`, 90-day TTL), with a D1
fallback to `photo_request.(group_chat_id, group_message_id)` when a member
replies directly to a request card. Telegram already holds the full chat
history, so no `request_message` table is needed. Media relays download and
re-upload through the Worker within Telegram's 20 MB bot limit.
