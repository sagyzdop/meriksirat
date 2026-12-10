# Album review lives on the website and drafts are unlisted in the gallery UI

> **Draft** — proposed for review in [#43](https://github.com/sagyzdop/meriksirat/issues/43).
> **Amends [ADR-0005](0005-album-drive-folders-are-always-public.md)** for the
> `/albums` listing only: Drive folders and direct `/albums/$albumId` links stay
> permanently public with no backend access gate.

There is one album concept: `album` and `album_member` gain the editorial fields
from the old bot (`request_id`, `review_status`, `caption`, submission/review/
publication timestamps, plus per-author `co_author_approved` and
`minimum_eligible` on `album_member`, with owners also given a row). Editorial
`review_status` (`draft`, `awaiting_review`, `revision_required`, `approved`,
`published`) is separate from derived storage health
([ADR-0018](0018-album-status-is-derived-with-six-statuses.md)).

Photographers submit and resubmit directly from `/albums/$albumId`, removing the
old bot's clipboard-parsing bridge. Q&T approves or requests revision on the
website (guarded by `last_submitted_at` while preserving `first_submitted_at`
for deadline grading); Internal then confirms co-authors and minimum
eligibility, copies the generated Telegram HTML post to publish manually in the
club channel, and clicks **Mark as published**. Request status on
`photo_request` is derived from assignments and linked albums' `review_status`
([ADR-0006](0006-parent-status-derived-from-items.md)).

New albums start as `draft` (existing albums backfill to `published`) and stay
unlisted in the public `/albums` gallery UI until `published`, backed by a
published partial index so 24-card pagination stays dense. There is no backend
authorization check on viewing an unlisted album, keeping ADR-0005's direct CDN
delivery intact so reviewers and co-authors can open drafts by link.
