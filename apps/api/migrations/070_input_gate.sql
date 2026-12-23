-- The first gate: what was stopped before any model read it. It says what kind of thing and what
-- happened next, never the words, the file's name or the design.
CREATE TABLE gate_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  person_id text REFERENCES people (id) ON DELETE SET NULL,
  -- Where it was: a file, a draft, a question to Desk, and so on.
  place text NOT NULL,
  aim text NOT NULL CHECK (aim IN ('injection', 'secret', 'personal', 'marking', 'file')),
  -- Such as "card" or "instruction".
  kind text NOT NULL,
  hidden boolean NOT NULL DEFAULT false,
  -- Stopped at the door, taken out by the person, or kept because they said it's a false alarm.
  outcome text NOT NULL DEFAULT 'stopped' CHECK (outcome IN ('stopped', 'removed', 'kept')),
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX gate_events_org ON gate_events (org_id, at DESC);

-- The highest confidential marking that may go to the AI, for each way of reaching a model. With no
-- row, it's Confidential.
CREATE TABLE gate_markings (
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  route text NOT NULL,
  highest text NOT NULL CHECK (highest IN ('public', 'internal', 'confidential', 'restricted')),
  PRIMARY KEY (org_id, route)
);

-- Words in a draft's files that nobody would see, and how the files were marked.
ALTER TABLE solution_drafts ADD COLUMN buried jsonb NOT NULL DEFAULT '[]';
ALTER TABLE solution_drafts ADD COLUMN marking text
  CHECK (marking IN ('public', 'internal', 'confidential', 'restricted'));
