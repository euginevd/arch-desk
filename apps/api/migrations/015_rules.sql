-- 015: an organisation's own rules (#80). They live in its Git repo, and arch-desk only reads
-- them. Each new commit loads as the next version. A rules owner publishes a version, and reviews
-- use the published one.

-- One rules repo for each organisation.
CREATE TABLE rules_connections (
  org_id text PRIMARY KEY REFERENCES organisations (id) ON DELETE CASCADE,
  -- owner/name on GitHub.
  repo_full_name text NOT NULL
    CHECK (repo_full_name ~ '^[A-Za-z0-9-]{1,39}/[A-Za-z0-9._-]{1,100}$'),
  branch text NOT NULL,
  -- The GitHub App's installation on the repo. Empty for a public repo, which needs none.
  installation_id bigint,
  connected_by text NOT NULL REFERENCES people (id),
  connected_at timestamptz NOT NULL DEFAULT now(),
  -- The last time the repo was checked, even when nothing had changed.
  last_synced_at timestamptz
);

-- No cascade from the organisation: a signed record names the version it used, so versions stay.
CREATE TABLE rules_versions (
  org_id text NOT NULL REFERENCES organisations (id),
  number integer NOT NULL CHECK (number > 0),
  -- Where it was read from. The connection can change later, and this doesn't.
  repo_full_name text NOT NULL,
  branch text NOT NULL,
  commit_sha text NOT NULL CHECK (commit_sha ~ '^[0-9a-f]{40}$'),
  status text NOT NULL CHECK (status IN ('draft', 'broken', 'published', 'superseded')),
  -- The rules as they were read, checked against RuleSchema on the way in and out.
  rules jsonb NOT NULL CHECK (jsonb_typeof(rules) = 'array'),
  -- What's wrong with the files, one plain sentence each.
  problems jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(problems) = 'array'),
  loaded_by text NOT NULL REFERENCES people (id),
  loaded_at timestamptz NOT NULL DEFAULT now(),
  published_by text REFERENCES people (id),
  published_at timestamptz,
  PRIMARY KEY (org_id, number),
  CHECK ((status = 'broken') = (jsonb_array_length(problems) > 0)),
  CHECK ((status IN ('published', 'superseded')) = (published_by IS NOT NULL)),
  CHECK ((published_by IS NULL) = (published_at IS NULL))
);

-- Only one version is in use at a time.
CREATE UNIQUE INDEX rules_versions_one_published ON rules_versions (org_id)
  WHERE status = 'published';

-- A saved version keeps its rules for good. All that can happen to it is being published, then
-- being replaced by a later one.
CREATE FUNCTION rules_version_is_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (OLD.status = 'draft' AND NEW.status = 'published'
          OR OLD.status = 'published' AND NEW.status = 'superseded'
             AND NEW.published_by = OLD.published_by AND NEW.published_at = OLD.published_at)
       AND to_jsonb(NEW) - ARRAY['status', 'published_by', 'published_at']
         = to_jsonb(OLD) - ARRAY['status', 'published_by', 'published_at'] THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'a saved rules version never changes';
END;
$$;

CREATE TRIGGER rules_versions_fixed
  BEFORE UPDATE OR DELETE ON rules_versions
  FOR EACH ROW EXECUTE FUNCTION rules_version_is_fixed();

CREATE TRIGGER rules_versions_no_truncate
  BEFORE TRUNCATE ON rules_versions
  FOR EACH STATEMENT EXECUTE FUNCTION rules_version_is_fixed();
