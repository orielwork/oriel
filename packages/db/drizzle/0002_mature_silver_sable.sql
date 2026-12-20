ALTER TABLE `items` ADD `payload_expires_at` integer;--> statement-breakpoint
ALTER TABLE `items` ADD `deletion_token` text;--> statement-breakpoint
ALTER TABLE `sessions` ADD `deletion_token` text;--> statement-breakpoint
ALTER TABLE `tasks` ADD `deletion_token` text;--> statement-breakpoint
ALTER TABLE `workspaces` ADD `last_purged_at` integer;