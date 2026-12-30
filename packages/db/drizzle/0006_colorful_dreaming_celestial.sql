PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_workspaces` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`time_zone` text DEFAULT 'UTC' NOT NULL,
	`day_start_hour` integer DEFAULT 4 NOT NULL,
	`older_after_days` integer DEFAULT 14 NOT NULL,
	`purge_after_days` integer,
	`payload_retention_days` integer DEFAULT 30 NOT NULL,
	`focus_minutes` integer DEFAULT 25 NOT NULL,
	`focus_check_in_minutes` integer DEFAULT 60 NOT NULL,
	`check_in_grace_minutes` integer DEFAULT 10 NOT NULL,
	`abandon_after_minutes` integer DEFAULT 30 NOT NULL,
	`last_purged_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "ws_day_start_range" CHECK("__new_workspaces"."day_start_hour" between 0 and 23),
	CONSTRAINT "ws_positive_days" CHECK("__new_workspaces"."older_after_days" > 0 and "__new_workspaces"."payload_retention_days" > 0 and ("__new_workspaces"."purge_after_days" is null or "__new_workspaces"."purge_after_days" > 0)),
	CONSTRAINT "ws_positive_focus_minutes" CHECK("__new_workspaces"."focus_minutes" > 0 and "__new_workspaces"."focus_check_in_minutes" > 0 and "__new_workspaces"."check_in_grace_minutes" > 0 and "__new_workspaces"."abandon_after_minutes" > 0)
);
--> statement-breakpoint
INSERT INTO `__new_workspaces`("id", "name", "time_zone", "day_start_hour", "older_after_days", "purge_after_days", "payload_retention_days", "focus_minutes", "focus_check_in_minutes", "check_in_grace_minutes", "abandon_after_minutes", "last_purged_at", "created_at", "updated_at") SELECT "id", "name", "time_zone", "day_start_hour", "older_after_days", "purge_after_days", "payload_retention_days", 25, 60, 10, 30, "last_purged_at", "created_at", "updated_at" FROM `workspaces`;--> statement-breakpoint
DROP TABLE `workspaces`;--> statement-breakpoint
ALTER TABLE `__new_workspaces` RENAME TO `workspaces`;--> statement-breakpoint
PRAGMA foreign_keys=ON;