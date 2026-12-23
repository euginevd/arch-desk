-- What stands behind a decision after it's made: a named owner for each condition and exception,
-- the evidence a project team gives, and an exception that's closed because its gap is gone. The
-- signed record never changes, so all of this is kept beside it.
--
-- A design can also be rejected now: signed, with a reason, and not to go ahead.

ALTER TABLE design_reviews DROP CONSTRAINT design_reviews_status_check,
  ADD CONSTRAINT design_reviews_status_check CHECK
    (status IN ('queued', 'running', 'stopped', 'drafted', 'sent-back', 'signed', 'rejected'));

ALTER TABLE decision_records DROP CONSTRAINT decision_records_status_check,
  DROP CONSTRAINT decision_records_check,
  ADD CONSTRAINT decision_records_status_check
    CHECK (status IN ('draft', 'sent-back', 'signed', 'superseded', 'rejected')),
  ADD CONSTRAINT decision_records_issued_check
    CHECK ((status IN ('signed', 'superseded', 'rejected')) = (issued IS NOT NULL AND sha256 IS NOT NULL));

CREATE OR REPLACE FUNCTION decided_review_is_locked() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('signed', 'sent-back', 'rejected') THEN
    RAISE EXCEPTION 'review % is % and locked', OLD.id, OLD.status;
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE OR REPLACE FUNCTION decided_findings_are_locked() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  at_review uuid := CASE TG_OP WHEN 'INSERT' THEN NEW.review_id ELSE OLD.review_id END;
BEGIN
  IF EXISTS (SELECT 1 FROM design_reviews
              WHERE id = at_review AND status IN ('signed', 'sent-back', 'rejected')) THEN
    RAISE EXCEPTION 'the findings of review % are locked', at_review;
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE OR REPLACE FUNCTION design_is_open(which text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM design_reviews
                  WHERE design_id = which AND status NOT IN ('signed', 'sent-back', 'rejected'))
      -- The latest version is whole and still waiting for its review to start.
      OR EXISTS (SELECT 1 FROM design_versions v
                  WHERE v.design_id = which AND v.missing = '[]' AND v.text_deleted_at IS NULL
                    AND v.version = (SELECT max(version) FROM design_versions WHERE design_id = which)
                    AND NOT EXISTS (SELECT 1 FROM design_reviews r
                                     WHERE r.design_id = v.design_id AND r.design_version = v.version))
$$;

-- Who answers for a condition being met, or for the risk an exception carries. The newest row is
-- the one that counts, and the ones before it stay.
CREATE TABLE accountable_owners (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id text NOT NULL REFERENCES organisations (id),
  decision_id text REFERENCES decision_records (id),
  -- Which condition, counted from 1 in the order the record has them.
  n integer CHECK (n > 0),
  exception_id text REFERENCES design_exceptions (id),
  person_id text NOT NULL REFERENCES people (id),
  set_by text NOT NULL REFERENCES people (id),
  set_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((decision_id IS NULL) = (n IS NULL)),
  CHECK ((decision_id IS NULL) <> (exception_id IS NULL))
);
CREATE INDEX accountable_owners_org ON accountable_owners (org_id, id);
CREATE TRIGGER accountable_owners_only_added BEFORE UPDATE OR DELETE ON accountable_owners
  FOR EACH ROW EXECUTE FUNCTION only_added();

-- What a project team says shows a condition is met, and a named architect asking for more.
CREATE TABLE condition_evidence (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id text NOT NULL REFERENCES organisations (id),
  decision_id text NOT NULL REFERENCES decision_records (id),
  n integer NOT NULL CHECK (n > 0),
  kind text NOT NULL CHECK (kind IN ('evidence', 'more')),
  -- Sealed (vault.ts), so the server checks how long each is.
  note text NOT NULL CHECK (note <> ''),
  -- Where the evidence is kept: a link, or a ticket's number.
  reference text CHECK (reference <> ''),
  by_id text NOT NULL REFERENCES people (id),
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX condition_evidence_of ON condition_evidence (decision_id, n, id);
CREATE TRIGGER condition_evidence_only_added BEFORE UPDATE OR DELETE ON condition_evidence
  FOR EACH ROW EXECUTE FUNCTION only_added();

-- An exception that isn't needed any more, because its gap is fixed.
CREATE TABLE exception_closures (
  exception_id text PRIMARY KEY REFERENCES design_exceptions (id),
  org_id text NOT NULL REFERENCES organisations (id),
  reason text NOT NULL CHECK (reason <> ''),
  closed_by text NOT NULL REFERENCES people (id),
  closed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER exception_closures_only_added BEFORE UPDATE OR DELETE ON exception_closures
  FOR EACH ROW EXECUTE FUNCTION only_added();
