DROP INDEX `request_assignment_active_uniq`;--> statement-breakpoint
DROP INDEX `request_assignment_photographer_status_idx`;--> statement-breakpoint
DROP INDEX `request_assignment_replacementTo_idx`;--> statement-breakpoint
DROP INDEX `request_assignment_requestId_idx`;--> statement-breakpoint
ALTER TABLE `request_assignment` RENAME TO `request_photographer`;--> statement-breakpoint
CREATE UNIQUE INDEX `request_photographer_active_uniq` ON `request_photographer` (`request_id`,`photographer_user_id`) WHERE "request_photographer"."status" = 'assigned';--> statement-breakpoint
CREATE INDEX `request_photographer_photographer_status_idx` ON `request_photographer` (`photographer_user_id`,`status`);--> statement-breakpoint
CREATE INDEX `request_photographer_replacementTo_idx` ON `request_photographer` (`replacement_to_user_id`) WHERE "request_photographer"."replacement_to_user_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `request_photographer_requestId_idx` ON `request_photographer` (`request_id`);--> statement-breakpoint
ALTER TABLE `photo_request` ADD `event_start_minutes` integer;--> statement-breakpoint
ALTER TABLE `photo_request` ADD `event_end_minutes` integer;--> statement-breakpoint
ALTER TABLE `photo_request` ADD `completed_at` integer;--> statement-breakpoint
ALTER TABLE `photo_request` ADD `completed_by` text REFERENCES user(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `photo_request` ADD `counts_toward_semester_total` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `photo_request` ADD `rejected_at` integer;--> statement-breakpoint
ALTER TABLE `photo_request` ADD `rejected_by` text REFERENCES user(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `photo_request` ADD `rejection_reason` text;
