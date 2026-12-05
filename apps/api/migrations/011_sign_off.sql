-- Sign off and the evidence pack (#56). The architect signs the go-live decision with a fresh
-- sign-in. Signing saves the evidence pack exactly as issued, with its SHA-256, and the raw trace,
-- and locks the review: a signed review changes only through a new review. Each condition of a
-- "go with conditions" becomes an action with an owner and a due date.

ALTER TABLE reviews ADD COLUMN signoff jsonb;

CREATE TABLE review_packs (
  review_id uuid PRIMARY KEY REFERENCES reviews (id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  -- The pack as issued, byte for byte: its hash is recorded at sign-off.
  html text NOT NULL,
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  trace jsonb NOT NULL,
  trace_sha256 text NOT NULL CHECK (trace_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE review_conditions (
  review_id uuid NOT NULL REFERENCES reviews (id) ON DELETE CASCADE,
  id text NOT NULL CHECK (id ~ '^c[0-9]{1,3}$'),
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  position integer NOT NULL,
  text text NOT NULL CHECK (length(text) BETWEEN 1 AND 500),
  owner text NOT NULL CHECK (length(owner) BETWEEN 1 AND 120),
  due_on date NOT NULL,
  PRIMARY KEY (review_id, id)
);
CREATE INDEX review_conditions_org ON review_conditions (org_id, due_on);

-- A signed review is read only: nothing about it changes in place.
CREATE FUNCTION signed_review_is_read_only() RETURNS trigger AS $$
BEGIN
  IF OLD.status = 'signed' THEN
    RAISE EXCEPTION 'review % is signed off and read only', OLD.id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER reviews_signed_read_only BEFORE UPDATE ON reviews
  FOR EACH ROW EXECUTE FUNCTION signed_review_is_read_only();
