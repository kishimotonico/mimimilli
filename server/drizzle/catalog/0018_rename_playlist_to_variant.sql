ALTER TABLE `works` RENAME COLUMN "default_playlist_id" TO "default_variant_id";--> statement-breakpoint
ALTER TABLE `playlists` RENAME TO `variants`;--> statement-breakpoint
ALTER TABLE `tracks` RENAME COLUMN "playlist_id" TO "variant_id";--> statement-breakpoint
DROP INDEX `idx_playlists_work_position`;--> statement-breakpoint
DROP INDEX `idx_playlists_work_name`;--> statement-breakpoint
DROP INDEX `idx_tracks_playlist_position`;--> statement-breakpoint
CREATE INDEX `idx_variants_work_position` ON `variants` (`work_id`,`position`);--> statement-breakpoint
CREATE INDEX `idx_variants_work_name` ON `variants` (`work_id`,`name`);--> statement-breakpoint
CREATE INDEX `idx_tracks_variant_position` ON `tracks` (`work_id`,`variant_id`,`position`);
