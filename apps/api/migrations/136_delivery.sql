-- 136: from the money to a live system (docs/requests.md): the project manager and the delivery lead,
-- what each of them writes down, and what's checked once it's running.

ALTER TABLE person_roles DROP CONSTRAINT person_roles_role_check,
  ADD CONSTRAINT person_roles_role_check CHECK (role IN (
    'requester', 'sponsor', 'analyst', 'project_manager', 'project_team', 'delivery_lead',
    'named_architect', 'lead_reviewer', 'administrator'));

-- What a reviewer specialises in. It adds to their role, and never takes anything away.
CREATE TABLE person_specialties (
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organisations (id),
  specialty text NOT NULL CHECK (specialty IN ('security')),
  PRIMARY KEY (person_id, org_id, specialty)
);

-- The same append-only list now holds every step a person writes down, up to the benefits check.
ALTER TABLE request_approvals DROP CONSTRAINT request_approvals_step_check,
  ADD CONSTRAINT request_approvals_step_check CHECK (step IN (
    'board', 'money', 'team', 'plan', 'release', 'results', 'live', 'benefits'));

-- Who runs it, and who builds it.
CREATE TABLE request_delivery (
  request_id text PRIMARY KEY REFERENCES business_cases (request_id),
  org_id text NOT NULL REFERENCES organisations (id),
  manager_id text REFERENCES people (id),
  manager_at timestamptz,
  lead_id text REFERENCES people (id),
  lead_at timestamptz,
  CHECK ((manager_id IS NULL) = (manager_at IS NULL)),
  CHECK ((lead_id IS NULL) = (lead_at IS NULL))
);

-- Something that changed while it was being built. Each is answered once, and both are kept.
CREATE TABLE delivery_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id text NOT NULL REFERENCES request_delivery (request_id),
  org_id text NOT NULL REFERENCES organisations (id),
  words text NOT NULL,
  by_id text NOT NULL REFERENCES people (id),
  at timestamptz NOT NULL DEFAULT now(),
  -- Whether the signed design still covers it, and why.
  covered boolean,
  answer text,
  answered_by text REFERENCES people (id),
  answered_at timestamptz,
  CHECK ((answer IS NULL) = (answered_at IS NULL) AND (answer IS NULL) = (answered_by IS NULL)
     AND (answer IS NULL) = (covered IS NULL))
);
CREATE INDEX delivery_changes_request ON delivery_changes (request_id, at);

-- Each must-have, the part of the design that meets it, and the test that shows it.
CREATE TABLE requirement_links (
  request_id text NOT NULL REFERENCES business_requirements (request_id),
  -- Counted from 1, in the order the finished requirements have them.
  n integer NOT NULL CHECK (n > 0),
  org_id text NOT NULL REFERENCES organisations (id),
  section text,
  section_by text REFERENCES people (id),
  test text,
  passed boolean,
  test_by text REFERENCES people (id),
  tested_at timestamptz,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (request_id, n),
  CHECK ((test IS NULL) = (passed IS NULL))
);

-- A signed decision looked at again. The newest one says when it's next due.
CREATE TABLE decision_checkups (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  decision_id text NOT NULL REFERENCES decision_records (id),
  org_id text NOT NULL REFERENCES organisations (id),
  holds boolean NOT NULL,
  note text NOT NULL,
  next_on date NOT NULL,
  by_id text NOT NULL REFERENCES people (id),
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX decision_checkups_decision ON decision_checkups (decision_id, id DESC);

CREATE FUNCTION delivery_record_is_kept() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'delivery_changes' AND TG_OP = 'UPDATE' THEN
    IF OLD.answer IS NULL AND (NEW.id, NEW.request_id, NEW.org_id, NEW.words, NEW.by_id, NEW.at)
       IS NOT DISTINCT FROM (OLD.id, OLD.request_id, OLD.org_id, OLD.words, OLD.by_id, OLD.at) THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'what was written down here is kept';
END;
$$;
CREATE TRIGGER delivery_changes_kept BEFORE UPDATE OR DELETE ON delivery_changes
  FOR EACH ROW EXECUTE FUNCTION delivery_record_is_kept();
CREATE TRIGGER decision_checkups_kept BEFORE UPDATE OR DELETE ON decision_checkups
  FOR EACH ROW EXECUTE FUNCTION delivery_record_is_kept();
CREATE TRIGGER decision_checkups_no_truncate BEFORE TRUNCATE ON decision_checkups
  FOR EACH STATEMENT EXECUTE FUNCTION delivery_record_is_kept();

-- A reviewer can change a threat model and sign it. A change is a new one, so the last one stays.
ALTER TABLE threat_models
  ADD COLUMN edits text REFERENCES threat_models (id),
  ADD COLUMN signed_by text REFERENCES people (id),
  ADD COLUMN signed_at timestamptz,
  ADD CHECK ((signed_by IS NULL) = (signed_at IS NULL)),
  ADD CHECK (signed_by IS NULL OR status = 'done');
CREATE OR REPLACE FUNCTION threat_model_is_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'waiting' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'done' AND OLD.decision_id IS NULL
     AND NEW.decision_id IS NOT NULL
     AND to_jsonb(NEW) - 'decision_id' = to_jsonb(OLD) - 'decision_id' THEN
    RETURN NEW;
  END IF;
  -- Signed once, before the decision locks it.
  IF TG_OP = 'UPDATE' AND OLD.status = 'done' AND OLD.decision_id IS NULL
     AND OLD.signed_by IS NULL AND NEW.signed_by IS NOT NULL
     AND to_jsonb(NEW) - 'signed_by' - 'signed_at' = to_jsonb(OLD) - 'signed_by' - 'signed_at' THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'threat models never change once they are written';
END;
$$;

-- The approved pattern a low-risk design follows. With one, a single reviewer agent checks it.
ALTER TABLE design_versions ADD COLUMN follows text;

-- Where the organisation keeps its list of AI systems. arch-desk only links to it.
ALTER TABLE organisations ADD COLUMN ai_inventory_url text CHECK (ai_inventory_url ~ '^https://');

ALTER TABLE emails DROP CONSTRAINT emails_kind_check,
  ADD CONSTRAINT emails_kind_check CHECK (kind IN (
    'to-decide', 'handed-over', 'changes', 'decided', 'message', 'condition-due', 'exception-due',
    'request-sent', 'request-message', 'request-decided', 'request-joined', 'request-withdrawn',
    'case-ready', 'case-sent', 'case-returned', 'case-signed', 'project-ready', 'design-ready',
    'build-ready', 'build-changed', 'build-answered', 'results-ready', 'went-live',
    'benefits-due'));
