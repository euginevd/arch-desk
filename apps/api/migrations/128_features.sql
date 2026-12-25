-- One place for every on and off switch. A row says which way an organisation set one, and no row
-- means nobody has touched it, so it's how the code starts it (features.ts).
ALTER TABLE org_features ADD COLUMN is_on boolean NOT NULL DEFAULT true;

-- Two switches that had columns of their own.
INSERT INTO org_features (org_id, feature, is_on)
SELECT id, 'copy-prompt', false FROM organisations WHERE NOT copy_prompt
ON CONFLICT DO NOTHING;
INSERT INTO org_features (org_id, feature, is_on)
SELECT id, 'tests-on-plan', true FROM organisations WHERE tests_on_plan
ON CONFLICT DO NOTHING;
ALTER TABLE organisations DROP COLUMN copy_prompt, DROP COLUMN tests_on_plan;

-- What the install's settings file fixes on or off, for everyone. The server writes it as it starts.
CREATE TABLE feature_locks (
  feature text PRIMARY KEY,
  is_on boolean NOT NULL
);
