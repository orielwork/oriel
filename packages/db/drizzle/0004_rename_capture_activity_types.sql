UPDATE `activity_events` SET `type` = 'capture_captured' WHERE `type` = 'item_captured';--> statement-breakpoint
UPDATE `activity_events` SET `type` = 'capture_processed' WHERE `type` = 'item_processed';--> statement-breakpoint
UPDATE `activity_events` SET `type` = 'capture_reopened' WHERE `type` = 'item_reopened';--> statement-breakpoint
DELETE FROM `activity_events` WHERE `type` IN ('sweep', 'review');
