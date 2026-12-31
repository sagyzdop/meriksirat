# Every album goes through review on the website and drafts stay unlisted

> **Amends [ADR-0005](0005-album-drive-folders-are-always-public.md)** for the
> `/albums` listing only: Drive folders and direct `/albums/$albumId` links stay
> permanently public with no backend access gate.

There is one album concept, and **every album goes through review**, including
self-initiative albums (`request_id IS NULL`). Those follow the same steps as
albums linked to a request, with no deadline and no reminders.

Three facts are kept apart, because tying them together left no way to approve
quality, credit a shoot, or keep an album out of the gallery independently:

- **Quality review** (`review_status`, owned by Quality & Technical via
  `canReviewAlbums`): `draft`, `awaiting_review`, `revision_required` or
  `approved`.
- **Listed** (owned by Internal via `canApprovePublication`): whether a
  quality-approved album shows on `/albums`. Albums stay unlisted after QT
  approves quality until Internal publishes them (defaulting to listed on
  publication, or kept unlisted for private club events).
- **Posted** (owned by Internal via `canApprovePublication`): whether a listed
  album was sent to the NU Image Telegram channel.

Internal (`canApprovePublication`) also sets **Counts toward semester total**
(one toggle per album for all of its authors) and confirms co-authors
(`album_member.co_author_approved`) in the same **Publish & credit** step. It
defaults on for albums linked to a request and off for self-initiative albums,
which do not count by club policy, and does not depend on listing or posting.
Anyone who joins as a co-author after Internal's decision needs confirming
before the album counts for them.

Quality & Technical reviewers with `canReviewAlbums` only check photo quality:
they approve quality or send an album back with feedback (and, for open linked
requests, a new deadline). Nobody approves quality on an album they authored,
except an `admin`. QT can also send an already-approved album back for revision,
which unlists it, clears its publication decision and stops it counting until it
is re-approved and republished. Photos added after approval do not trigger a new
review.

Internal members with `canApprovePublication` handle everything after quality
approval in one **Publish & credit** workflow: choosing whether to list the
album on `/albums`, whether it counts toward semester totals, confirming
co-authors, and optionally sending the generated post to the public Telegram
channel via the member bot after an editable preview. The public channel has its
own setting, separate from `TELEGRAM_CLUB_CHANNEL_ID`, which receives the
activity logs. This replaces the earlier plan of copying the post by hand. Internal
can update listing, credit, or co-author confirmation at any time and can post a
listed album later.

This covers all four club scenarios cleanly:

- **Public album from a request**: QT approves quality; Internal lists on
  `/albums`, counts toward semester total (default on), confirms co-authors, and
  posts to Telegram.
- **Private club event from a request**: if uploaded to Meriksirat, QT approves
  quality and Internal keeps it unlisted (`listed = false`) while marking it as
  counting toward semester total; if delivered completely outside Meriksirat,
  Internal closes the request with off-platform semester credit
  ([ADR-0030](0030-requests-are-closed-by-hand.md)).
- **Personal photoshoot from a request**: if uploaded, kept unlisted and not
  counting; if delivered outside Meriksirat, Internal closes the request without
  semester credit ([ADR-0030](0030-requests-are-closed-by-hand.md)).
- **Public self-initiative album**: QT approves quality; Internal lists on
  `/albums`, leaves semester counting off (default), and posts to Telegram.

An album links to at most one request and a request can have many albums.
Photographers link albums to requests they are on, including completed ones, since
albums can arrive late; after approval only staff can change the link. While an
album is linked, its event name and date come from the request and are locked, so
the two cannot disagree. Unlinking keeps the values and makes them editable.
Linking or reviewing an album never changes the request's status
([ADR-0030](0030-requests-are-closed-by-hand.md)).

Review status is separate from derived storage health
([ADR-0018](0018-album-status-is-derived-with-six-statuses.md)) and is labeled
**Review** in admin tables and filters. Deleted and Lost albums drop out of the
review queue and cannot be posted.

Existing albums are backfilled as approved, listed, unlinked and counting, because
albums could not be linked to requests when they were made.

There is no authorization check on viewing an unlisted album, keeping ADR-0005's
direct CDN delivery intact, so reviewers, co-authors and customers can open it by
link. "Unlisted" means hidden from the gallery, not private.
