ALTER TABLE convention_revisions ADD COLUMN index_json TEXT;
--> statement-breakpoint
UPDATE convention_revisions SET index_json = CASE WHEN json_valid(snapshot_json) THEN json_object(
  'id', json_extract(snapshot_json, '$.id'),
  'slug', json_extract(snapshot_json, '$.slug'),
  'name', json_extract(snapshot_json, '$.name'),
  'acronym', json_extract(snapshot_json, '$.acronym'),
  'city', json_extract(snapshot_json, '$.city'),
  'region', json_extract(snapshot_json, '$.region'),
  'country', json_extract(snapshot_json, '$.country'),
  'startsOn', json_extract(snapshot_json, '$.startsOn'),
  'endsOn', json_extract(snapshot_json, '$.endsOn'),
  'timezone', json_extract(snapshot_json, '$.timezone'),
  'venue', json_extract(snapshot_json, '$.venue'),
  'availability', json_extract(snapshot_json, '$.availability'),
  'scheduleStatus', json_extract(snapshot_json, '$.scheduleStatus'),
  'revision', json_extract(snapshot_json, '$.revision'),
  'sessionCount', json_array_length(snapshot_json, '$.sessions')
) END;
