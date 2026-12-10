-- Organizations let outside con staff edit only their own cons (#160).
--
-- Platform roles stay on admin_members: owner and editor are catalog-wide, and
-- the new `member` role has no platform rights at all; a member's only access
-- comes from org_members. Org roles live on org_members.
CREATE TABLE `organizations` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	`created_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `organizations_name_unique` ON `organizations` (`name` COLLATE NOCASE);
--> statement-breakpoint
-- admin_members must accept `member`, and SQLite cannot alter a CHECK, so the
-- table is rebuilt. D1 enforces foreign keys and DROP TABLE deletes every row
-- first, which would cascade to admin_sessions and sign everyone out. The
-- sessions are set aside, their table is dropped, and both come back after.
CREATE TABLE `admin_sessions_0010_backup` AS
SELECT `token_hash`, `email`, `created_at`, `expires_at`, `verified_at`
FROM `admin_sessions`;
--> statement-breakpoint
DROP TABLE `admin_sessions`;
--> statement-breakpoint
CREATE TABLE `admin_members_0010_new` (
	`email` text PRIMARY KEY NOT NULL,
	`role` text NOT NULL CHECK (`role` IN ('owner', 'editor', 'member')),
	`status` text DEFAULT 'active' NOT NULL CHECK (`status` IN ('active', 'disabled')),
	`created_at` integer NOT NULL,
	`created_by` text,
	`display_name` text
);
--> statement-breakpoint
INSERT INTO `admin_members_0010_new` (`email`, `role`, `status`, `created_at`, `created_by`, `display_name`)
SELECT `email`, `role`, `status`, `created_at`, `created_by`, `display_name`
FROM `admin_members`;
--> statement-breakpoint
DROP TABLE `admin_members`;
--> statement-breakpoint
ALTER TABLE `admin_members_0010_new` RENAME TO `admin_members`;
--> statement-breakpoint
-- As in 0005: any new membership completes setup, and the admin_setup latch
-- (untouched here) survives deletion of every member.
CREATE TRIGGER `admin_member_completes_setup`
AFTER INSERT ON `admin_members`
BEGIN
  INSERT OR IGNORE INTO `admin_setup` (`id`, `completed_at`)
  VALUES (1, NEW.created_at);
END;
--> statement-breakpoint
-- Exactly as in 0003.
CREATE TABLE `admin_sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL REFERENCES `admin_members`(`email`) ON DELETE CASCADE,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`verified_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `admin_sessions_email_idx` ON `admin_sessions` (`email`);
--> statement-breakpoint
CREATE INDEX `admin_sessions_expiry_idx` ON `admin_sessions` (`expires_at`);
--> statement-breakpoint
INSERT INTO `admin_sessions` (`token_hash`, `email`, `created_at`, `expires_at`, `verified_at`)
SELECT `token_hash`, `email`, `created_at`, `expires_at`, `verified_at`
FROM `admin_sessions_0010_backup`;
--> statement-breakpoint
DROP TABLE `admin_sessions_0010_backup`;
--> statement-breakpoint
-- Created only after the rebuild, so dropping the old admin_members could not
-- cascade into it. Removing a member removes their org memberships.
CREATE TABLE `org_members` (
	`org_id` text NOT NULL REFERENCES `organizations`(`id`) ON DELETE CASCADE,
	`member_email` text NOT NULL REFERENCES `admin_members`(`email`) ON DELETE CASCADE,
	`org_role` text NOT NULL CHECK (`org_role` IN ('org_owner', 'org_editor')),
	`created_at` integer NOT NULL,
	`created_by` text NOT NULL,
	PRIMARY KEY (`org_id`, `member_email`)
);
--> statement-breakpoint
CREATE INDEX `org_members_member_idx` ON `org_members` (`member_email`);
--> statement-breakpoint
-- An org invite lets an address with no membership receive a sign-in code.
-- The first code they enter makes them a `member` with these org roles.
CREATE TABLE `org_invites` (
	`org_id` text NOT NULL REFERENCES `organizations`(`id`) ON DELETE CASCADE,
	`email` text NOT NULL,
	`org_role` text NOT NULL CHECK (`org_role` IN ('org_owner', 'org_editor')),
	`invited_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	PRIMARY KEY (`org_id`, `email`)
);
--> statement-breakpoint
CREATE INDEX `org_invites_email_idx` ON `org_invites` (`email`);
--> statement-breakpoint
-- When ConPaws last emailed an org invite to this address for this org. It is
-- kept when the invite is withdrawn, so withdrawing and inviting again cannot
-- skip the org owner's resend cooldown.
CREATE TABLE `org_invite_sends` (
	`org_id` text NOT NULL REFERENCES `organizations`(`id`) ON DELETE CASCADE,
	`email` text NOT NULL,
	`sent_at` integer NOT NULL,
	PRIMARY KEY (`org_id`, `email`)
);
--> statement-breakpoint
-- NULL is a staff-maintained con that only the platform team can edit, which
-- is every existing con. No cascade: an org with cons cannot be deleted.
ALTER TABLE `conventions` ADD COLUMN `org_id` text REFERENCES `organizations`(`id`);
--> statement-breakpoint
CREATE INDEX `conventions_org_idx` ON `conventions` (`org_id`);
--> statement-breakpoint
-- Org activity finds each con's latest hand-over row, and the org invite
-- limit counts an org's recent invite emails; both look rows up by resource.
CREATE INDEX `audit_log_resource_idx` ON `audit_log` (`resource_type`, `resource_id`, `created_at`);
