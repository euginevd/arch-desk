-- How much each person, each address and the whole app has done lately (limits.ts). It's in the
-- database so two servers count together. An address is kept as a fingerprint, for a day at most.
CREATE TABLE limit_counts (
  name text NOT NULL,
  who text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  count int NOT NULL,
  PRIMARY KEY (name, who)
);

-- Sessions ended by signing out. A session is a signed cookie, so without this a copy of one would
-- work until it ran out. Kept as a fingerprint until then.
CREATE TABLE ended_sessions (
  sha256 text PRIMARY KEY CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  until timestamptz NOT NULL
);
-- Someone who lost a device has their sign-in reset. Every session from before then ends too.
ALTER TABLE people ADD COLUMN sessions_from timestamptz;

-- Work that's done once a day, whichever server gets to it first.
CREATE TABLE daily_jobs (
  name text PRIMARY KEY,
  ran_on date
);
INSERT INTO daily_jobs (name) VALUES ('delete-design-text');

-- How long a design's text is kept after it was last decided. Empty: for good.
ALTER TABLE organisations ADD COLUMN keep_designs_days int
  CHECK (keep_designs_days BETWEEN 30 AND 3650);

-- A version's text can go. Its fingerprint, its files' names and everything decided on it stay.
ALTER TABLE design_versions ADD COLUMN text_deleted_at timestamptz;

CREATE FUNCTION design_is_open(which text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM design_reviews
                  WHERE design_id = which AND status NOT IN ('signed', 'sent-back'))
      -- The latest version is whole and still waiting for its review to start.
      OR EXISTS (SELECT 1 FROM design_versions v
                  WHERE v.design_id = which AND v.missing = '[]' AND v.text_deleted_at IS NULL
                    AND v.version = (SELECT max(version) FROM design_versions WHERE design_id = which)
                    AND NOT EXISTS (SELECT 1 FROM design_reviews r
                                     WHERE r.design_id = v.design_id AND r.design_version = v.version))
$$;

-- A version still never changes, but for its text going, once and whole.
CREATE FUNCTION design_version_is_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.text_deleted_at IS NULL AND NEW.text_deleted_at IS NOT NULL
     AND NEW.body = '' AND NEW.parts = '{}'
     AND to_jsonb(NEW) - ARRAY['body', 'parts', 'text_deleted_at']
       = to_jsonb(OLD) - ARRAY['body', 'parts', 'text_deleted_at'] THEN
    IF design_is_open(OLD.design_id) THEN
      RAISE EXCEPTION 'design % is still being reviewed', OLD.design_id;
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION '% rows are only ever added', TG_TABLE_NAME;
END;
$$;
DROP TRIGGER design_versions_only_added ON design_versions;
CREATE TRIGGER design_versions_fixed BEFORE UPDATE OR DELETE ON design_versions
  FOR EACH ROW EXECUTE FUNCTION design_version_is_fixed();
