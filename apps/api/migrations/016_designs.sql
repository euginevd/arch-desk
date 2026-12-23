-- 016: designs, their reviews, and the decisions signed on them (#78). Nothing here cascades from
-- the organisation, because signed records are kept for years.

CREATE SEQUENCE design_numbers;
CREATE SEQUENCE decision_numbers;
CREATE SEQUENCE exception_numbers;

CREATE TABLE designs (
  id text PRIMARY KEY DEFAULT 'D-' || lpad(nextval('design_numbers')::text, 4, '0'),
  org_id text NOT NULL REFERENCES organisations (id),
  team_id text NOT NULL REFERENCES project_teams (id),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 300),
  ai_system boolean NOT NULL,
  -- One id follows a design from intake to signature.
  trace_id text NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX designs_org ON designs (org_id, created_at DESC);

-- Each version exactly as it was read. A change is a new version.
CREATE TABLE design_versions (
  design_id text NOT NULL REFERENCES designs (id),
  version integer NOT NULL CHECK (version > 0),
  org_id text NOT NULL REFERENCES organisations (id),
  stage text NOT NULL CHECK (stage IN ('idea', 'design', 'build')),
  source jsonb NOT NULL,
  -- The four parts intake found. One that's missing isn't here.
  parts jsonb NOT NULL,
  missing jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(missing) = 'array'),
  body text NOT NULL,
  -- The design's fingerprint: SHA-256 of the text the agents read.
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  submitted_by text NOT NULL REFERENCES people (id),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (design_id, version)
);

-- The uploaded files. Their bytes are in file storage, named by their own SHA-256.
CREATE TABLE design_files (
  design_id text NOT NULL,
  version integer NOT NULL,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  bytes integer NOT NULL CHECK (bytes >= 0),
  PRIMARY KEY (design_id, version, name),
  FOREIGN KEY (design_id, version) REFERENCES design_versions (design_id, version)
);

-- One review of one version, against one published version of the rules.
CREATE TABLE design_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id text NOT NULL REFERENCES organisations (id),
  design_id text NOT NULL,
  design_version integer NOT NULL,
  rules_version integer NOT NULL,
  rules jsonb NOT NULL,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'stopped', 'drafted', 'sent-back', 'signed')),
  briefs jsonb NOT NULL DEFAULT '[]',
  tasks jsonb NOT NULL DEFAULT '[]',
  -- What's missing when a review stopped. With a gap, it can't be signed.
  gaps jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(gaps) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (design_id, design_version),
  FOREIGN KEY (design_id, design_version) REFERENCES design_versions (design_id, version),
  FOREIGN KEY (org_id, rules_version) REFERENCES rules_versions (org_id, number)
);
CREATE INDEX design_reviews_org ON design_reviews (org_id, created_at DESC);

CREATE TABLE design_findings (
  review_id uuid NOT NULL REFERENCES design_reviews (id),
  id text NOT NULL CHECK (id ~ '^F-[0-9]{2,3}$'),
  rule text NOT NULL,
  level text NOT NULL CHECK (level IN ('high', 'medium', 'low')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'fixed', 'accepted')),
  -- The whole finding, checked against FindingSchema on the way in and out.
  body jsonb NOT NULL,
  PRIMARY KEY (review_id, id)
);
CREATE INDEX design_findings_rule ON design_findings (rule);

-- A finding a named architect accepted until a date. Extending one adds a new row.
CREATE TABLE design_exceptions (
  id text PRIMARY KEY DEFAULT 'E-' || lpad(nextval('exception_numbers')::text, 4, '0'),
  org_id text NOT NULL REFERENCES organisations (id),
  design_id text NOT NULL REFERENCES designs (id),
  review_id uuid NOT NULL,
  finding_id text NOT NULL,
  rule text NOT NULL,
  title text NOT NULL,
  reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 4000),
  accepted_by text NOT NULL REFERENCES people (id),
  accepted_at timestamptz NOT NULL DEFAULT now(),
  ends_on date NOT NULL,
  extends text UNIQUE REFERENCES design_exceptions (id),
  FOREIGN KEY (review_id, finding_id) REFERENCES design_findings (review_id, id)
);
CREATE INDEX design_exceptions_org ON design_exceptions (org_id, ends_on);

CREATE TABLE decision_records (
  id text PRIMARY KEY DEFAULT 'DR-' || lpad(nextval('decision_numbers')::text, 4, '0'),
  org_id text NOT NULL REFERENCES organisations (id),
  kind text NOT NULL CHECK (kind IN ('design', 'go-live')),
  design_id text NOT NULL REFERENCES designs (id),
  review_id uuid UNIQUE REFERENCES design_reviews (id),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'sent-back', 'signed', 'superseded')),
  -- What the agent drafted, as the architect last edited it.
  body jsonb NOT NULL,
  -- The record as issued, byte for byte, and its fingerprint.
  issued text,
  sha256 text CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  decided_by text REFERENCES people (id),
  decided_at timestamptz,
  reasons text,
  replaces text REFERENCES decision_records (id),
  replaced_by text REFERENCES decision_records (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status IN ('signed', 'superseded')) = (issued IS NOT NULL AND sha256 IS NOT NULL)),
  CHECK ((status = 'draft') = (decided_by IS NULL)),
  CHECK ((status = 'superseded') = (replaced_by IS NOT NULL))
);
CREATE INDEX decision_records_org ON decision_records (org_id, created_at DESC);
-- One signed record in force for each design and kind.
CREATE UNIQUE INDEX decision_records_in_force ON decision_records (design_id, kind)
  WHERE status = 'signed';

-- A decided record never changes, except that a signed one can be replaced by a newer one.
CREATE FUNCTION decision_record_is_locked() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'decision records are kept';
  END IF;
  IF OLD.status = 'draft' THEN
    RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'signed' AND NEW.status = 'superseded'
     AND to_jsonb(NEW) - ARRAY['status', 'replaced_by']
       = to_jsonb(OLD) - ARRAY['status', 'replaced_by'] THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'decision record % is % and locked', OLD.id, OLD.status;
END;
$$;
CREATE TRIGGER decision_records_locked BEFORE UPDATE OR DELETE ON decision_records
  FOR EACH ROW EXECUTE FUNCTION decision_record_is_locked();
CREATE TRIGGER decision_records_no_truncate BEFORE TRUNCATE ON decision_records
  FOR EACH STATEMENT EXECUTE FUNCTION decision_record_is_locked();

-- Submitted versions, their files and exceptions are only ever added.
CREATE FUNCTION only_added() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% rows are only ever added', TG_TABLE_NAME;
END;
$$;
CREATE TRIGGER design_versions_only_added BEFORE UPDATE OR DELETE ON design_versions
  FOR EACH ROW EXECUTE FUNCTION only_added();
CREATE TRIGGER design_files_only_added BEFORE UPDATE OR DELETE ON design_files
  FOR EACH ROW EXECUTE FUNCTION only_added();
CREATE TRIGGER design_exceptions_only_added BEFORE UPDATE OR DELETE ON design_exceptions
  FOR EACH ROW EXECUTE FUNCTION only_added();

-- A decided review keeps its findings as they were.
CREATE FUNCTION decided_review_is_locked() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('signed', 'sent-back') THEN
    RAISE EXCEPTION 'review % is % and locked', OLD.id, OLD.status;
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
CREATE TRIGGER design_reviews_locked BEFORE UPDATE OR DELETE ON design_reviews
  FOR EACH ROW EXECUTE FUNCTION decided_review_is_locked();

CREATE FUNCTION decided_findings_are_locked() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  at_review uuid := CASE TG_OP WHEN 'INSERT' THEN NEW.review_id ELSE OLD.review_id END;
BEGIN
  IF EXISTS (SELECT 1 FROM design_reviews
              WHERE id = at_review AND status IN ('signed', 'sent-back')) THEN
    RAISE EXCEPTION 'the findings of review % are locked', at_review;
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
CREATE TRIGGER design_findings_locked BEFORE INSERT OR UPDATE OR DELETE ON design_findings
  FOR EACH ROW EXECUTE FUNCTION decided_findings_are_locked();
