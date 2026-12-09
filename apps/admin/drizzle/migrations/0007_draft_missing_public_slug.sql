-- A published row with no public slug stayed in the public list beside the
-- convention that took the URL. Draft those rows. published_revision stays
-- so the console can publish a new URL.
UPDATE `conventions`
SET `status` = 'draft'
WHERE `status` = 'published'
  AND `published_slug` IS NULL;
