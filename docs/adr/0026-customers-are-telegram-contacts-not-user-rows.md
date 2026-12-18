# Customers are Telegram contacts on requests, not user rows

Any Telegram user may submit photography requests through the customer bot
without an NU Google account. Meriksirat's `user` table stays exclusively for
Better Auth website accounts
([ADR-0014](0014-signup-is-nu-only-and-starts-with-drive.md)), with no separate
`members` table and no synthetic placeholder rows for Telegram-only clients.

Inserting email-less clients into `user` was rejected: Better Auth requires
`user.email NOT NULL UNIQUE`, and admin member lists, broadcasts and CSV exports
all read `user`, so synthetic rows would leak external clients into member views
and require account merging if a client later signed in with Google.

Instead, `photo_request` stores `customer_telegram_chat_id` (`NOT NULL`,
indexed), `customer_telegram_username` and `customer_name`, plus a nullable
`customer_user_id` foreign key filled automatically when the chat ID matches a
linked `user`. Club members resolve from Telegram via `user.telegram_chat_id`
(`user_telegramChatId_idx`), and member-bot handlers enforce
`isMember && status === 'Active' && !bannedAt`.

Because the customer bot stores Telegram IDs, names and relayed messages from
people who do not have Meriksirat accounts,
[docs/privacy-policy.md](../privacy-policy.md) (Part D) covers customer-bot data
explicitly. Retention limits follow the same boundaries: customer bot flow
sessions expire after 1 hour (`customer-session:*`), cross-bot reply routing
keys expire after 90 days (`msg-route:*`), and `photo_request` customer contact
details are retained for up to 2 years after the event date for club
coordination and accountability, or anonymized earlier on request.
