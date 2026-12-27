-- 134: the business case (docs/requests.md), and the role that writes them.
ALTER TABLE person_roles DROP CONSTRAINT person_roles_role_check,
  ADD CONSTRAINT person_roles_role_check CHECK (role IN (
    'requester', 'sponsor', 'business_analyst', 'project_team', 'named_architect', 'lead_reviewer',
    'administrator'
  ));

-- One for each request a sponsor backed. The request itself is locked by then, so this is beside it.
CREATE TABLE business_cases (
  request_id text PRIMARY KEY REFERENCES requests (id),
  org_id text NOT NULL REFERENCES organisations (id),
  -- open: being written. sent: the sponsor has it. signed: it never changes again.
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'sent', 'signed')),
  -- Who writes it: a business analyst or its sponsor. Null until someone picks it up.
  writer_id text REFERENCES people (id),
  -- The sponsor sent it back, and it hasn't been sent again.
  returned boolean NOT NULL DEFAULT false,
  draft_status text NOT NULL CHECK (draft_status IN ('waiting', 'done', 'failed')),
  -- What the desk drafted, and the case as it is now. Both sealed.
  draft jsonb,
  page jsonb,
  made_at timestamptz NOT NULL DEFAULT now(),
  signed_at timestamptz,
  -- The case as signed, byte for byte, and its fingerprint.
  issued text,
  sha256 text CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  CHECK (status = 'open' OR (writer_id IS NOT NULL AND page IS NOT NULL)),
  CHECK ((status = 'signed') = (issued IS NOT NULL AND sha256 IS NOT NULL AND signed_at IS NOT NULL))
);
CREATE INDEX business_cases_org ON business_cases (org_id, status);
INSERT INTO business_cases (request_id, org_id, draft_status)
  SELECT id, org_id, 'failed' FROM requests WHERE result = 'go-ahead';

-- What's said about the case is kept apart from what the sponsor read before backing the request.
ALTER TABLE request_notes ADD COLUMN on_case boolean NOT NULL DEFAULT false;

ALTER TABLE emails DROP CONSTRAINT emails_kind_check,
  ADD CONSTRAINT emails_kind_check CHECK (kind IN (
    'to-decide', 'handed-over', 'changes', 'decided', 'message', 'condition-due',
    'request-sent', 'request-message', 'request-decided', 'request-joined', 'request-withdrawn',
    'case-ready', 'case-sent', 'case-returned', 'case-signed'));

-- A signed case never changes.
CREATE FUNCTION business_case_is_locked() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'signed business cases are kept';
  END IF;
  IF OLD.status = 'signed' THEN
    RAISE EXCEPTION 'the business case for % is signed and locked', OLD.request_id;
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
CREATE TRIGGER business_cases_locked BEFORE UPDATE OR DELETE ON business_cases
  FOR EACH ROW EXECUTE FUNCTION business_case_is_locked();
CREATE TRIGGER business_cases_no_truncate BEFORE TRUNCATE ON business_cases
  FOR EACH STATEMENT EXECUTE FUNCTION business_case_is_locked();
