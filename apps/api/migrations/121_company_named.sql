-- When an administrator said this is their company's name. A new install asks for it first, and
-- until then the app shows its own name. An install with published standards is set up already.
ALTER TABLE organisations ADD COLUMN named_at timestamptz;
UPDATE organisations SET named_at = now()
 WHERE id IN (SELECT org_id FROM rules_versions WHERE status = 'published');
