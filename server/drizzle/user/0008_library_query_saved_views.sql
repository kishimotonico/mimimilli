DROP TABLE `smart_folders`;--> statement-breakpoint
CREATE TABLE `smart_folders` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`query_json` text NOT NULL,
	`sort` text,
	`sort_fixed` integer DEFAULT 0 NOT NULL,
	`group_by_json` text,
	`group_sort` text,
	`position` integer NOT NULL,
	`created_at` text NOT NULL,
	CONSTRAINT "smart_folders_sort_fixed_needs_sort" CHECK("smart_folders"."sort_fixed" = 0 OR "smart_folders"."sort" IS NOT NULL)
);
--> statement-breakpoint
DELETE FROM `app_settings` WHERE `key` = 'smart_folders_seeded';
