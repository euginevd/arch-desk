-- 135: what comes after a signed business case (docs/requests.md): who approved it, the business
-- requirements, and the design a solution architect starts from them.

-- One word for the role. 134 is only on the branch this comes from.
ALTER TABLE person_roles DROP CONSTRAINT person_roles_role_check;
UPDATE person_roles SET role = 'analyst' WHERE role = 'business_analyst';
ALTER TABLE person_roles ADD CONSTRAINT person_roles_role_check CHECK (role IN (
  'requester', 'sponsor', 'analyst', 'project_team', 'named_architect', 'lead_reviewer',
  'administrator'
));

-- Approvals given outside arch-desk, written down here so everyone can see them. The latest one for a
-- step counts, and none is ever changed.
CREATE TABLE request_approvals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id text NOT NULL REFERENCES requests (id),
  org_id text NOT NULL REFERENCES organisations (id),
  step text NOT NULL CHECK (step IN ('board', 'money')),
  agreed boolean NOT NULL,
  -- Who approved it, as it was typed, and anything they said. Both sealed.
  who text NOT NULL,
  note text,
  by_id text NOT NULL REFERENCES people (id),
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX request_approvals_request ON request_approvals (request_id, step, id DESC);
CREATE FUNCTION request_approval_is_kept() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'recorded approvals are kept';
END;
$$;
CREATE TRIGGER request_approvals_kept BEFORE UPDATE OR DELETE ON request_approvals
  FOR EACH ROW EXECUTE FUNCTION request_approval_is_kept();
CREATE TRIGGER request_approvals_no_truncate BEFORE TRUNCATE ON request_approvals
  FOR EACH STATEMENT EXECUTE FUNCTION request_approval_is_kept();

-- Beside the case, because they're finished after it's signed and locked.
CREATE TABLE business_requirements (
  request_id text PRIMARY KEY REFERENCES business_cases (request_id),
  org_id text NOT NULL REFERENCES organisations (id),
  -- The words, sealed. Null until someone writes some.
  page jsonb,
  -- The solution architect who picked it up.
  architect_id text REFERENCES people (id),
  picked_at timestamptz,
  finished_at timestamptz,
  issued text,
  sha256 text CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  -- What they started from it: a draft, then the design it was sent as.
  draft_id uuid REFERENCES solution_drafts (id) ON DELETE SET NULL,
  design_id text REFERENCES designs (id),
  CHECK ((finished_at IS NULL) = (issued IS NULL) AND (issued IS NULL) = (sha256 IS NULL))
);
INSERT INTO business_requirements (request_id, org_id) SELECT request_id, org_id FROM business_cases;
CREATE FUNCTION business_requirements_are_locked() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'finished business requirements are kept';
  END IF;
  -- Only the design that came from them can still change.
  IF OLD.issued IS NOT NULL AND (TG_OP = 'DELETE' OR
     (NEW.page, NEW.architect_id, NEW.finished_at, NEW.issued, NEW.sha256) IS DISTINCT FROM
     (OLD.page, OLD.architect_id, OLD.finished_at, OLD.issued, OLD.sha256)) THEN
    RAISE EXCEPTION 'the business requirements for % are finished and locked', OLD.request_id;
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
CREATE TRIGGER business_requirements_locked BEFORE UPDATE OR DELETE ON business_requirements
  FOR EACH ROW EXECUTE FUNCTION business_requirements_are_locked();
CREATE TRIGGER business_requirements_no_truncate BEFORE TRUNCATE ON business_requirements
  FOR EACH STATEMENT EXECUTE FUNCTION business_requirements_are_locked();

ALTER TABLE emails DROP CONSTRAINT emails_kind_check,
  ADD CONSTRAINT emails_kind_check CHECK (kind IN (
    'to-decide', 'handed-over', 'changes', 'decided', 'message', 'condition-due',
    'request-sent', 'request-message', 'request-decided', 'request-joined', 'request-withdrawn',
    'case-ready', 'case-sent', 'case-returned', 'case-signed', 'design-ready'));
