-- A design one reviewer handed to another. The newest one says who has the design, before the
-- team's own reviewer does (050_team_architect.sql). It decides nothing: any reviewer who didn't
-- submit the design can still sign it.
CREATE TABLE design_handovers (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id text NOT NULL REFERENCES organisations (id),
  design_id text NOT NULL REFERENCES designs (id),
  -- Nobody, when no reviewer had it.
  from_id text REFERENCES people (id),
  to_id text NOT NULL REFERENCES people (id),
  by_id text NOT NULL REFERENCES people (id),
  handed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX design_handovers_design ON design_handovers (design_id, id DESC);

-- Whether someone gets emails. Each person sets their own.
ALTER TABLE people ADD COLUMN emails boolean NOT NULL DEFAULT true;

-- Each email, from the moment something happens until it's sent or isn't. It holds ids and never the
-- words, so nothing from a design is kept here. The words are made as it's sent (emails.ts).
CREATE TABLE emails (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id text NOT NULL REFERENCES organisations (id),
  person_id text NOT NULL REFERENCES people (id),
  design_id text NOT NULL REFERENCES designs (id),
  kind text NOT NULL CHECK (kind IN
    ('to-decide', 'handed-over', 'changes', 'decided', 'message', 'condition-due')),
  detail jsonb NOT NULL DEFAULT '{}',
  -- For something that's only ever told once.
  once text UNIQUE,
  status text NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'sent', 'not-sent', 'failed')),
  -- Why it wasn't sent.
  why text CHECK (why IN ('demo', 'no-server', 'switched-off', 'no-access')),
  tries integer NOT NULL DEFAULT 0,
  next_try timestamptz NOT NULL DEFAULT now(),
  made_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);
CREATE INDEX emails_waiting ON emails (next_try) WHERE status = 'waiting';
CREATE INDEX emails_org ON emails (org_id, id DESC);
