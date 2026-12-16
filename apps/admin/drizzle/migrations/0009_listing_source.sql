ALTER TABLE conventions ADD COLUMN listing_source TEXT NOT NULL DEFAULT 'conpaws_staff' CHECK (listing_source IN ('conpaws_staff', 'organizer'));
--> statement-breakpoint
DROP TRIGGER convention_revisions_no_update;
--> statement-breakpoint
UPDATE convention_revisions SET index_json = json_set(index_json, '$.providedBy', 'conpaws_staff', '$.officialUrl', source_url) WHERE index_json IS NOT NULL AND json_valid(index_json);
--> statement-breakpoint
CREATE TRIGGER convention_revisions_no_update BEFORE UPDATE ON convention_revisions BEGIN SELECT RAISE(ABORT, 'convention revisions are immutable'); END;
