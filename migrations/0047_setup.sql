CREATE TABLE `photo_request` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`customer_telegram_chat_id` text NOT NULL,
	`customer_telegram_username` text,
	`customer_name` text NOT NULL,
	`customer_user_id` text,
	`event_name` text NOT NULL,
	`organization` text NOT NULL,
	`event_date` integer NOT NULL,
	`event_time` text NOT NULL,
	`location` text NOT NULL,
	`photographers_needed` integer NOT NULL,
	`reward` text NOT NULL,
	`default_deadline` integer NOT NULL,
	`group_chat_id` text,
	`group_message_id` text,
	`cancelled_at` integer,
	`cancelled_by` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`customer_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `photo_request_customerTelegramChatId_idx` ON `photo_request` (`customer_telegram_chat_id`);--> statement-breakpoint
CREATE INDEX `photo_request_groupChatId_groupMessageId_idx` ON `photo_request` (`group_chat_id`,`group_message_id`);--> statement-breakpoint
CREATE INDEX `photo_request_eventDate_idx` ON `photo_request` (`event_date`);--> statement-breakpoint
CREATE INDEX `user_telegramChatId_idx` ON `user` (`telegram_chat_id`);