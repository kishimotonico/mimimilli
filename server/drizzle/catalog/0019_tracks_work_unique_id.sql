DROP INDEX `idx_tracks_work`;--> statement-breakpoint
CREATE UNIQUE INDEX `uq_tracks_work_id` ON `tracks` (`work_id`,`id`);