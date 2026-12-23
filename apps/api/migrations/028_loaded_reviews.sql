-- 028: reviews made in a coding agent and loaded here to be signed (#102). The review, its findings
-- and its draft are saved like any other. This says where they came from.
CREATE TABLE loaded_reviews (
  review_id uuid PRIMARY KEY REFERENCES design_reviews (id),
  org_id text NOT NULL REFERENCES organisations (id),
  -- What the coding agent called the design, and which version it was there. A later version of the
  -- same design is found by this name.
  design_ref text NOT NULL CHECK (length(design_ref) BETWEEN 1 AND 60),
  design_version integer NOT NULL CHECK (design_version > 0),
  -- The coding agent and the models, as the file gives them. Nothing here can check either.
  tool text NOT NULL,
  tool_version text NOT NULL,
  models jsonb NOT NULL CHECK (jsonb_typeof(models) = 'array'),
  -- The version of the rules in use when it was loaded. The review has the one it was made with.
  rules_in_use integer NOT NULL,
  -- The file's own fingerprint, so the same review can't be loaded twice.
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  loaded_by text NOT NULL REFERENCES people (id),
  loaded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, sha256),
  FOREIGN KEY (org_id, rules_in_use) REFERENCES rules_versions (org_id, number)
);
CREATE INDEX loaded_reviews_design ON loaded_reviews (org_id, design_ref);

CREATE TRIGGER loaded_reviews_only_added BEFORE UPDATE OR DELETE ON loaded_reviews
  FOR EACH ROW EXECUTE FUNCTION only_added();
