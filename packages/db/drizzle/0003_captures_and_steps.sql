ALTER TABLE `items` RENAME TO `captures`;--> statement-breakpoint
CREATE TABLE `__new_captures` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`title` text,
	`text` text NOT NULL,
	`source` text DEFAULT 'http' NOT NULL,
	`payload` text,
	`payload_expires_at` integer,
	`processed_at` integer,
	`deleted_at` integer,
	`deletion_token` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_captures`(`id`, `workspace_id`, `title`, `text`, `source`, `payload`, `payload_expires_at`, `processed_at`, `deleted_at`, `deletion_token`, `created_at`, `updated_at`) SELECT `id`, `workspace_id`, NULL, `text`, `source`, `payload`, `payload_expires_at`, `processed_at`, `deleted_at`, `deletion_token`, `created_at`, `updated_at` FROM `captures`;--> statement-breakpoint
DROP TABLE `captures`;--> statement-breakpoint
ALTER TABLE `__new_captures` RENAME TO `captures`;--> statement-breakpoint
CREATE INDEX `captures_inbox_idx` ON `captures` (`workspace_id`,`deleted_at`,`processed_at`,`created_at`);--> statement-breakpoint
CREATE INDEX `captures_updated_idx` ON `captures` (`workspace_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `steps` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`task_id` text NOT NULL,
	`content` text NOT NULL,
	`rank` text NOT NULL,
	`completed_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "steps_content_nonempty" CHECK(length(trim("steps"."content", ' ' || char(9) || char(10) || char(13))) > 0)
);
--> statement-breakpoint
CREATE INDEX `steps_task_idx` ON `steps` (`task_id`,`rank`);--> statement-breakpoint
INSERT INTO `steps`(`id`, `workspace_id`, `task_id`, `content`, `rank`, `completed_at`, `created_at`, `updated_at`) SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-7' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))), `workspace_id`, `id`, `next_action`, 'a0', CASE WHEN `status` = 'done' THEN `completed_at` END, `created_at`, `updated_at` FROM `tasks`;--> statement-breakpoint
CREATE TABLE `__new_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`trigger` text,
	`deadline` text,
	`planned_for` text,
	`rank` text,
	`status` text DEFAULT 'open' NOT NULL,
	`times_carried` integer DEFAULT 0 NOT NULL,
	`completed_at` integer,
	`deleted_at` integer,
	`deletion_token` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "tasks_completed_consistent" CHECK(("__new_tasks"."status" = 'done') = ("__new_tasks"."completed_at" is not null))
);
--> statement-breakpoint
INSERT INTO `__new_tasks`(`id`, `workspace_id`, `title`, `description`, `trigger`, `deadline`, `planned_for`, `rank`, `status`, `times_carried`, `completed_at`, `deleted_at`, `deletion_token`, `created_at`, `updated_at`) SELECT `id`, `workspace_id`, `title`, NULL, `trigger`, `deadline`, `planned_for`, `rank`, `status`, `times_carried`, `completed_at`, `deleted_at`, `deletion_token`, `created_at`, `updated_at` FROM `tasks`;--> statement-breakpoint
DROP TABLE `tasks`;--> statement-breakpoint
ALTER TABLE `__new_tasks` RENAME TO `tasks`;--> statement-breakpoint
CREATE INDEX `tasks_today_idx` ON `tasks` (`workspace_id`,`deleted_at`,`status`,`planned_for`,`rank`);--> statement-breakpoint
CREATE INDEX `tasks_updated_idx` ON `tasks` (`workspace_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `__new_session_events` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`session_id` text NOT NULL,
	`type` text NOT NULL,
	`at` integer NOT NULL,
	`capture_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`capture_id`) REFERENCES `captures`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "session_events_capture_only_on_interrupt" CHECK("__new_session_events"."capture_id" is null or "__new_session_events"."type" = 'interrupt')
);
--> statement-breakpoint
INSERT INTO `__new_session_events`(`id`, `workspace_id`, `session_id`, `type`, `at`, `capture_id`, `created_at`) SELECT `id`, `workspace_id`, `session_id`, `type`, `at`, `item_id`, `created_at` FROM `session_events`;--> statement-breakpoint
DROP TABLE `session_events`;--> statement-breakpoint
ALTER TABLE `__new_session_events` RENAME TO `session_events`;--> statement-breakpoint
CREATE INDEX `session_events_session_idx` ON `session_events` (`session_id`,`at`);--> statement-breakpoint
ALTER TABLE `activity_events` RENAME COLUMN `item_id` TO `capture_id`;--> statement-breakpoint
ALTER TABLE `activity_events` DROP COLUMN `outcome`;--> statement-breakpoint
ALTER TABLE `activity_events` ADD `step_id` text;--> statement-breakpoint
ALTER TABLE `daily_stats` RENAME COLUMN `items_captured` TO `captures_captured`;--> statement-breakpoint
ALTER TABLE `daily_stats` RENAME COLUMN `items_processed` TO `captures_processed`;--> statement-breakpoint
CREATE TABLE `__new_workspaces` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`time_zone` text DEFAULT 'UTC' NOT NULL,
	`day_start_hour` integer DEFAULT 4 NOT NULL,
	`older_after_days` integer DEFAULT 14 NOT NULL,
	`purge_after_days` integer,
	`payload_retention_days` integer DEFAULT 30 NOT NULL,
	`last_purged_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "ws_day_start_range" CHECK("__new_workspaces"."day_start_hour" between 0 and 23),
	CONSTRAINT "ws_positive_days" CHECK("__new_workspaces"."older_after_days" > 0 and "__new_workspaces"."payload_retention_days" > 0 and ("__new_workspaces"."purge_after_days" is null or "__new_workspaces"."purge_after_days" > 0))
);
--> statement-breakpoint
INSERT INTO `__new_workspaces`(`id`, `name`, `time_zone`, `day_start_hour`, `older_after_days`, `purge_after_days`, `payload_retention_days`, `last_purged_at`, `created_at`, `updated_at`) SELECT `id`, `name`, `time_zone`, `day_start_hour`, `archive_after_days`, NULL, `payload_retention_days`, `last_purged_at`, `created_at`, `updated_at` FROM `workspaces`;--> statement-breakpoint
DROP TABLE `workspaces`;--> statement-breakpoint
ALTER TABLE `__new_workspaces` RENAME TO `workspaces`;
