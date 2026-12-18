CREATE TABLE `request_assignment` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`request_id` integer NOT NULL,
	`photographer_user_id` text NOT NULL,
	`status` text DEFAULT 'assigned' NOT NULL,
	`deadline` integer,
	`assigned_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`replacement_to_user_id` text,
	`replacement_requested_at` integer,
	`reminder_3d_sent_at` integer,
	`reminder_due_day_sent_at` integer,
	`reminder_overdue_sent_at` integer,
	`overdue_internal_notified_at` integer,
	FOREIGN KEY (`request_id`) REFERENCES `photo_request`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`photographer_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`replacement_to_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `request_assignment_active_uniq` ON `request_assignment` (`request_id`,`photographer_user_id`) WHERE "request_assignment"."status" = 'assigned';--> statement-breakpoint
CREATE INDEX `request_assignment_photographer_status_idx` ON `request_assignment` (`photographer_user_id`,`status`);--> statement-breakpoint
CREATE INDEX `request_assignment_replacementTo_idx` ON `request_assignment` (`replacement_to_user_id`) WHERE "request_assignment"."replacement_to_user_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `request_assignment_requestId_idx` ON `request_assignment` (`request_id`);