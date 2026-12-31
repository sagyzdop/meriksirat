# Requests are closed by hand, not by their albums

A request's status used to be derived from its linked albums' review, so a
request could only finish by publishing an album, and customers saw the internal
review back and forth. Personal shoots, private club events and photos delivered
outside Meriksirat had no way to finish at all.

Staff with `canManageRequests` now complete, reject or reopen a request
themselves. Requests and albums know about each other through `album.request_id`,
but neither changes the other's status. We considered completing a request
automatically once every photographer's album was approved, and rejected it: staff
know when a job is done, and the albums alone cannot show it. Completing a request
with unapproved albums, or with none, warns but is allowed.

`photo_request` stores how it was closed (`completed_at`, `rejected_at` with a
reason, or `cancelled_at` for customer cancellations, each with who did it) plus
`counts_toward_semester_total` (default `false`), which Internal can enable when
completing a private shoot delivered outside Meriksirat so its assigned
photographers still receive semester-minimum credit without uploading a public
album ([ADR-0029](0029-request-cron-steps-and-preview-trigger.md)). Pending and
Taken are still derived from the number of photographers, in the spirit of
[ADR-0006](0006-parent-status-derived-from-items.md). Reopening a completed
request keeps its photographers and clears `counts_toward_semester_total`;
rejecting releases photographers, so a reopened rejected request starts with
none. A request the customer cancelled cannot be reopened.

There is no "personal" flag on requests. For albums uploaded to Meriksirat,
Internal decides both listing and semester counting per album
([ADR-0028](0028-album-review-and-unlisted-listing-on-website.md)); for
off-platform shoots, Internal decides whether the completed request counts when
closing it.
