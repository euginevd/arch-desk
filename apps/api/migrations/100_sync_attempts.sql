-- 100: the last time someone tried to sync the standards, and what went wrong if it failed.
-- last_synced_at stays the last time it worked.
ALTER TABLE rules_connections
  ADD COLUMN last_tried_at timestamptz,
  ADD COLUMN last_problem text;
UPDATE rules_connections SET last_tried_at = last_synced_at;
