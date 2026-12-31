ALTER TABLE `album` ADD `request_id` integer REFERENCES photo_request(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `album` ADD `review_status` text DEFAULT 'draft' NOT NULL;--> statement-breakpoint
ALTER TABLE `album` ADD `review_feedback` text;--> statement-breakpoint
ALTER TABLE `album` ADD `reviewed_at` integer;--> statement-breakpoint
ALTER TABLE `album` ADD `reviewed_by` text REFERENCES user(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `album` ADD `listed` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `album` ADD `counts_toward_semester_total` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `album` ADD `publication_decided_at` integer;--> statement-breakpoint
ALTER TABLE `album` ADD `publication_decided_by` text REFERENCES user(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `album` ADD `posted_at` integer;--> statement-breakpoint
ALTER TABLE `album` ADD `posted_by` text REFERENCES user(id) ON DELETE set null;--> statement-breakpoint
CREATE INDEX `album_requestId_idx` ON `album` (`request_id`);--> statement-breakpoint
CREATE INDEX `album_reviewStatus_idx` ON `album` (`review_status`,`event_date`);--> statement-breakpoint
ALTER TABLE `album_member` ADD `co_author_approved` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `settings` ADD `public_telegram_channel_id` text;--> statement-breakpoint
UPDATE `album` SET `review_status` = 'approved', `listed` = 1, `counts_toward_semester_total` = 1, `publication_decided_at` = `created_at`;--> statement-breakpoint
UPDATE `album_member` SET `co_author_approved` = 1;
