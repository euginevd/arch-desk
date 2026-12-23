-- 023: edits to a draft, the evidence pack for a signed decision, and asking for the fix behind an
-- exception (#96).

-- Goes up with every change to a draft, so two people can't write over each other.
ALTER TABLE decision_records ADD COLUMN revision integer NOT NULL DEFAULT 1;

-- Who changed what in a draft, with the words that were there before.
CREATE TABLE decision_edits (
  decision_id text NOT NULL REFERENCES decision_records (id),
  -- The revision the edit made.
  revision integer NOT NULL,
  -- Each part that changed, as it was.
  before jsonb NOT NULL CHECK (jsonb_typeof(before) = 'object'),
  edited_by text NOT NULL REFERENCES people (id),
  edited_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (decision_id, revision)
);

-- The evidence pack exactly as it was built at signing, and its fingerprint.
CREATE TABLE decision_packs (
  decision_id text PRIMARY KEY REFERENCES decision_records (id),
  html text NOT NULL,
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  built_at timestamptz NOT NULL DEFAULT now()
);

-- A named architect asks the project team to fix what an exception covers.
CREATE TABLE exception_fix_requests (
  exception_id text PRIMARY KEY REFERENCES design_exceptions (id),
  note text CHECK (length(note) BETWEEN 1 AND 1000),
  asked_by text NOT NULL REFERENCES people (id),
  asked_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER decision_edits_only_added BEFORE UPDATE OR DELETE ON decision_edits
  FOR EACH ROW EXECUTE FUNCTION only_added();
CREATE TRIGGER decision_packs_only_added BEFORE UPDATE OR DELETE ON decision_packs
  FOR EACH ROW EXECUTE FUNCTION only_added();
CREATE TRIGGER exception_fix_requests_only_added BEFORE UPDATE OR DELETE ON exception_fix_requests
  FOR EACH ROW EXECUTE FUNCTION only_added();
