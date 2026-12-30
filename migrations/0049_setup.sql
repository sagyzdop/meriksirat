CREATE TABLE `role` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`permissions` text DEFAULT '[]' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `role_name_unique` ON `role` (`name`);--> statement-breakpoint
CREATE TABLE `user_role` (
	`user_id` text NOT NULL,
	`role_id` integer NOT NULL,
	`assigned_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	PRIMARY KEY(`user_id`, `role_id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`role_id`) REFERENCES `role`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `user_role_roleId_idx` ON `user_role` (`role_id`);--> statement-breakpoint
INSERT OR IGNORE INTO `role` (`name`, `permissions`) VALUES ('Manager', '["canManageEquipment","canManageBookings","canManageMembers","canManageAlbums","canManageStorage","canManageSettings"]');--> statement-breakpoint
INSERT OR IGNORE INTO `user_role` (`user_id`, `role_id`) SELECT `u`.`id`, `r`.`id` FROM `user` `u` INNER JOIN `role` `r` ON `r`.`name` = 'Manager' WHERE `u`.`role` = 'manager';--> statement-breakpoint
UPDATE `user` SET `role` = 'user' WHERE `role` = 'manager';
