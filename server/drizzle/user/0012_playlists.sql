CREATE TABLE `playlist_items` (
	`id` text PRIMARY KEY NOT NULL,
	`playlist_id` text NOT NULL,
	`position` integer NOT NULL,
	`kind` text NOT NULL,
	`work_id` text NOT NULL,
	`track_id` text,
	`added_at` text NOT NULL,
	FOREIGN KEY (`playlist_id`) REFERENCES `playlists`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "playlist_items_kind" CHECK("playlist_items"."kind" IN ('work', 'track')),
	CONSTRAINT "playlist_items_track_id" CHECK(("playlist_items"."kind" = 'track') = ("playlist_items"."track_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX `idx_playlist_items_playlist_position` ON `playlist_items` (`playlist_id`,`position`);--> statement-breakpoint
CREATE INDEX `idx_playlist_items_work` ON `playlist_items` (`work_id`);--> statement-breakpoint
CREATE TABLE `playlists` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`position` integer NOT NULL,
	`pinned` integer DEFAULT false NOT NULL,
	`hidden` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`last_added_at` text,
	CONSTRAINT "playlists_not_pinned_and_hidden" CHECK(NOT ("playlists"."pinned" AND "playlists"."hidden"))
);
