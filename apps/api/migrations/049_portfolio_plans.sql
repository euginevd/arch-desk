-- 049: portfolio plans (ARC-49 and ARC-50). One plan covers everything the organisation runs. A named
-- architect signs it, and the next signed one takes its place.

CREATE SEQUENCE plan_numbers;

CREATE TABLE portfolio_plans (
  id text PRIMARY KEY DEFAULT 'PP-' || lpad(nextval('plan_numbers')::text, 4, '0'),
  org_id text NOT NULL REFERENCES organisations (id),
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'stopped', 'draft', 'sent-back', 'signed', 'superseded')),
  -- The version of the rules, and of the list that came with them.
  rules_version integer NOT NULL,
  -- What the planners were given, kept so a restart gives the same answer. Its words are sealed.
  given jsonb NOT NULL,
  -- How far each planner is, and what stopped the plan. Sealed too.
  tasks jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(tasks) = 'array'),
  gaps jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(gaps) = 'array'),
  -- What the planners drafted. Sealed.
  body jsonb,
  -- Every agent that worked on it, such as lead-planner@1.0.0, so a bad version's plans can be found.
  agents text[] NOT NULL DEFAULT '{}',
  -- The plan as signed, byte for byte, and its fingerprint.
  issued text,
  sha256 text CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  asked_by text NOT NULL REFERENCES people (id),
  asked_at timestamptz NOT NULL DEFAULT now(),
  decided_by text REFERENCES people (id),
  decided_at timestamptz,
  reasons text,
  replaces text REFERENCES portfolio_plans (id),
  replaced_by text REFERENCES portfolio_plans (id),
  FOREIGN KEY (org_id, rules_version) REFERENCES rules_versions (org_id, number),
  CHECK ((status IN ('signed', 'superseded')) = (issued IS NOT NULL AND sha256 IS NOT NULL)),
  CHECK ((status IN ('sent-back', 'signed', 'superseded')) = (decided_by IS NOT NULL)),
  CHECK (body IS NOT NULL OR status IN ('queued', 'running', 'stopped')),
  CHECK ((status = 'superseded') = (replaced_by IS NOT NULL))
);
CREATE INDEX portfolio_plans_org ON portfolio_plans (org_id, asked_at DESC);
-- One plan in the making, and one signed plan in force, for each organisation.
CREATE UNIQUE INDEX portfolio_plans_open ON portfolio_plans (org_id)
  WHERE status IN ('queued', 'running', 'draft');
CREATE UNIQUE INDEX portfolio_plans_in_force ON portfolio_plans (org_id) WHERE status = 'signed';

-- A decided plan never changes, except that a signed one can be replaced by a newer one.
CREATE FUNCTION portfolio_plan_is_locked() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'portfolio plans are kept';
  END IF;
  IF OLD.status IN ('queued', 'running', 'stopped', 'draft') THEN
    RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'signed' AND NEW.status = 'superseded'
     AND to_jsonb(NEW) - ARRAY['status', 'replaced_by']
       = to_jsonb(OLD) - ARRAY['status', 'replaced_by'] THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'portfolio plan % is % and locked', OLD.id, OLD.status;
END;
$$;
CREATE TRIGGER portfolio_plans_locked BEFORE UPDATE OR DELETE ON portfolio_plans
  FOR EACH ROW EXECUTE FUNCTION portfolio_plan_is_locked();
CREATE TRIGGER portfolio_plans_no_truncate BEFORE TRUNCATE ON portfolio_plans
  FOR EACH STATEMENT EXECUTE FUNCTION portfolio_plan_is_locked();
