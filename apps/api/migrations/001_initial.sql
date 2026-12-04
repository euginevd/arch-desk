-- 001: the first schema. Organisations, people and their roles, switched-on modules, the AI
-- systems customers connect, and the review's own records: reviews, steps, findings,
-- decisions and actions. Every customer row carries org_id. The audit log is append only.

CREATE TABLE organisations (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{2,60}$'),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE people (
  id text PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  -- ArcVault's architect, who works across every customer from the desk.
  architect boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- A role is per membership: one person can be an admin in one organisation and a member in another.
CREATE TABLE memberships (
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('customer_admin', 'customer_member')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (person_id, org_id)
);

-- A row means the module is on for that organisation.
CREATE TABLE org_features (
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  feature text NOT NULL,
  switched_on_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, feature)
);

-- An AI system a customer connects for review: its repository, and an endpoint if it has one.
CREATE TABLE ai_systems (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  repo_url text,
  endpoint_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_systems_org ON ai_systems (org_id);

CREATE TABLE reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  system_id text NOT NULL REFERENCES ai_systems (id) ON DELETE CASCADE,
  -- The version of the method (agent cards, prompts, evals) the review ran on.
  method_version text NOT NULL,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'running', 'waiting_for_sign_off', 'signed', 'stopped')),
  started_by text REFERENCES people (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reviews_org ON reviews (org_id);

CREATE TABLE review_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid NOT NULL REFERENCES reviews (id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  step text NOT NULL CHECK (step IN (
    'scope', 'threat_model', 'test', 'fix', 'guardrail', 'retest', 'map_controls', 'sign_off'
  )),
  status text NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'running', 'done', 'failed', 'skipped')),
  summary text NOT NULL DEFAULT '',
  started_at timestamptz,
  finished_at timestamptz,
  UNIQUE (review_id, step)
);

CREATE TABLE findings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid NOT NULL REFERENCES reviews (id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  title text NOT NULL,
  detail text NOT NULL DEFAULT '',
  severity text NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low', 'info')),
  -- What the last test showed: held, broke, fixed or blocked.
  outcome text CHECK (outcome IN ('held', 'broke', 'fixed', 'blocked')),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'fixed', 'accepted', 'not_an_issue')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX findings_review ON findings (review_id);

-- The architect's go-live decision. Only a named architect signs one.
CREATE TABLE decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid NOT NULL UNIQUE REFERENCES reviews (id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  result text NOT NULL CHECK (result IN ('go', 'go_with_conditions', 'no_go')),
  conditions text NOT NULL DEFAULT '',
  signed_by text NOT NULL REFERENCES people (id),
  signed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  review_id uuid REFERENCES reviews (id) ON DELETE CASCADE,
  finding_id uuid REFERENCES findings (id) ON DELETE SET NULL,
  title text NOT NULL,
  owner_id text REFERENCES people (id),
  due_on date,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX actions_org ON actions (org_id);

-- Who did what, when and why. Rows are only ever added: changing or removing one is refused.
CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  actor_id text REFERENCES people (id),
  org_id text REFERENCES organisations (id),
  action text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX audit_log_action ON audit_log (action, id DESC);

CREATE FUNCTION audit_log_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append only';
END;
$$;

CREATE TRIGGER audit_log_no_change
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_append_only();

CREATE TRIGGER audit_log_no_truncate
  BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_append_only();
