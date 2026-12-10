ALTER TABLE conventions ADD COLUMN listing_source TEXT NOT NULL DEFAULT 'conpaws_staff' CHECK (listing_source IN ('conpaws_staff', 'organizer'));
--> statement-breakpoint
DROP TRIGGER convention_revisions_no_update;
--> statement-breakpoint
UPDATE convention_revisions SET index_json = json_set(index_json, '$.providedBy', 'conpaws_staff', '$.officialUrl', (SELECT official_url FROM conventions WHERE conventions.id = convention_revisions.convention_id)), snapshot_json = json_set(snapshot_json, '$.providedBy', 'conpaws_staff', '$.officialUrl', (SELECT official_url FROM conventions WHERE conventions.id = convention_revisions.convention_id)) WHERE json_valid(snapshot_json);
--> statement-breakpoint
CREATE TRIGGER convention_revisions_no_update BEFORE UPDATE ON convention_revisions BEGIN SELECT RAISE(ABORT, 'convention revisions are immutable'); END;
