CREATE TABLE `activity_events` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`type` text NOT NULL,
	`day` text NOT NULL,
	`at` integer NOT NULL,
	`item_id` text,
	`task_id` text,
	`session_id` text,
	`source` text,
	`outcome` text,
	`age_ms` integer,
	`focus_ms` integer,
	`break_ms` integer,
	`interrupted_ms` integer,
	`interruptions` integer,
	`times_carried` integer,
	`count` integer,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `activity_day_idx` ON `activity_events` (`workspace_id`,`day`,`type`);--> statement-breakpoint
CREATE INDEX `activity_at_idx` ON `activity_events` (`workspace_id`,`at`);--> statement-breakpoint
CREATE TABLE `daily_stats` (
	`workspace_id` text NOT NULL,
	`day` text NOT NULL,
	`items_captured` integer DEFAULT 0 NOT NULL,
	`items_processed` integer DEFAULT 0 NOT NULL,
	`tasks_created` integer DEFAULT 0 NOT NULL,
	`tasks_planned` integer,
	`tasks_completed` integer DEFAULT 0 NOT NULL,
	`tasks_dropped` integer DEFAULT 0 NOT NULL,
	`tasks_carried` integer,
	`tasks_returned` integer,
	`sessions` integer DEFAULT 0 NOT NULL,
	`focus_ms` integer DEFAULT 0 NOT NULL,
	`break_ms` integer DEFAULT 0 NOT NULL,
	`interrupted_ms` integer DEFAULT 0 NOT NULL,
	`interruptions` integer DEFAULT 0 NOT NULL,
	`swept` integer DEFAULT false NOT NULL,
	`closed` integer DEFAULT false NOT NULL,
	`computed_at` integer NOT NULL,
	PRIMARY KEY(`workspace_id`, `day`),
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `items` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`text` text NOT NULL,
	`source` text DEFAULT 'http' NOT NULL,
	`payload` text,
	`outcome` text,
	`processed_at` integer,
	`deleted_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "items_processed_consistent" CHECK(("items"."outcome" is null) = ("items"."processed_at" is null))
);
--> statement-breakpoint
CREATE INDEX `items_inbox_idx` ON `items` (`workspace_id`,`deleted_at`,`outcome`,`created_at`);--> statement-breakpoint
CREATE INDEX `items_updated_idx` ON `items` (`workspace_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `session_events` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`session_id` text NOT NULL,
	`type` text NOT NULL,
	`at` integer NOT NULL,
	`item_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "session_events_item_only_on_interrupt" CHECK("session_events"."item_id" is null or "session_events"."type" = 'interrupt')
);
--> statement-breakpoint
CREATE INDEX `session_events_session_idx` ON `session_events` (`session_id`,`at`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`task_id` text NOT NULL,
	`planned_focus_minutes` integer DEFAULT 25 NOT NULL,
	`state` text DEFAULT 'focus' NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`deleted_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "sessions_ended_consistent" CHECK(("sessions"."state" = 'ended') = ("sessions"."ended_at" is not null)),
	CONSTRAINT "sessions_focus_positive" CHECK("sessions"."planned_focus_minutes" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_one_active_idx` ON `sessions` (`workspace_id`) WHERE "sessions"."ended_at" is null and "sessions"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX `sessions_task_idx` ON `sessions` (`task_id`);--> statement-breakpoint
CREATE INDEX `sessions_started_idx` ON `sessions` (`workspace_id`,`started_at`);--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`item_id` text,
	`title` text NOT NULL,
	`next_action` text NOT NULL,
	`trigger` text,
	`deadline` text,
	`planned_for` text,
	`rank` text,
	`status` text DEFAULT 'open' NOT NULL,
	`times_carried` integer DEFAULT 0 NOT NULL,
	`completed_at` integer,
	`deleted_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "tasks_completed_consistent" CHECK(("tasks"."status" = 'done') = ("tasks"."completed_at" is not null)),
	CONSTRAINT "tasks_next_action_nonempty" CHECK(length(trim("tasks"."next_action", ' ' || char(9) || char(10) || char(13))) > 0)
);
--> statement-breakpoint
CREATE INDEX `tasks_today_idx` ON `tasks` (`workspace_id`,`deleted_at`,`status`,`planned_for`,`rank`);--> statement-breakpoint
CREATE INDEX `tasks_item_idx` ON `tasks` (`item_id`);--> statement-breakpoint
CREATE INDEX `tasks_updated_idx` ON `tasks` (`workspace_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `workspaces` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`time_zone` text DEFAULT 'UTC' NOT NULL,
	`day_start_hour` integer DEFAULT 4 NOT NULL,
	`archive_after_days` integer DEFAULT 14 NOT NULL,
	`purge_after_days` integer DEFAULT 30 NOT NULL,
	`payload_retention_days` integer DEFAULT 30 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "ws_day_start_range" CHECK("workspaces"."day_start_hour" between 0 and 23),
	CONSTRAINT "ws_positive_days" CHECK("workspaces"."archive_after_days" > 0 and "workspaces"."purge_after_days" > 0 and "workspaces"."payload_retention_days" > 0)
);
