-- 139: Software Factory (docs/software-factory.md): one build of a signed design, its issues, every
-- try at each with what the gates found, and the switch that stops them all.
-- goes-back: yes
CREATE SEQUENCE factory_build_numbers;
CREATE TABLE factory_builds (
  id text PRIMARY KEY DEFAULT 'FB-' || lpad(nextval('factory_build_numbers')::text, 4, '0'),
  org_id text NOT NULL REFERENCES organisations (id),
  request_id text NOT NULL REFERENCES requests (id),
  design_id text NOT NULL REFERENCES designs (id),
  design_version integer NOT NULL,
  decision_id text NOT NULL REFERENCES decision_records (id),
  -- look: a person reads one change before it's merged. approval: the release waits for a person.
  -- stuck: its delivery lead says what happens next. held: someone stopped every build.
  status text NOT NULL DEFAULT 'working' CHECK (status IN (
    'working', 'look', 'approval', 'stuck', 'held', 'released', 'stopped')),
  -- What it was doing when it was held, to go back to.
  held_from text CHECK (held_from IN ('working', 'look', 'approval', 'stuck')),
  started_by text NOT NULL REFERENCES people (id),
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_by text REFERENCES people (id),
  ended_at timestamptz,
  -- What it works from, copied from the signed design when it started.
  spec text NOT NULL,
  planned text,
  problem text,
  -- The exact commit every gate passed, and the evidence for it.
  checked_commit text,
  pack text,
  pack_sha256 text,
  parts text,
  approved_by text REFERENCES people (id),
  approved_at timestamptz,
  released_commit text,
  CHECK ((approved_by IS NULL) = (approved_at IS NULL)),
  CHECK (approved_by IS NULL OR approved_by <> started_by),
  CHECK (status <> 'released' OR (approved_by IS NOT NULL AND released_commit IS NOT NULL))
);
-- One at a time for each request.
CREATE UNIQUE INDEX factory_builds_open ON factory_builds (request_id)
  WHERE status NOT IN ('released', 'stopped');
CREATE INDEX factory_builds_org ON factory_builds (org_id, started_at DESC);

CREATE TABLE factory_issues (
  build_id text NOT NULL REFERENCES factory_builds (id),
  n integer NOT NULL CHECK (n > 0),
  issue text NOT NULL,
  status text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'look', 'passed', 'merged')),
  tries integer NOT NULL DEFAULT 0,
  commit_sha text,
  -- Why a person has to read it before it's merged.
  why text,
  -- What a reviewer said when they sent it back.
  said text,
  read_by text REFERENCES people (id),
  read_at timestamptz,
  PRIMARY KEY (build_id, n)
);

-- Every try, kept. Issue 0 is the whole app, checked before its release.
CREATE TABLE factory_tries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  build_id text NOT NULL REFERENCES factory_builds (id),
  n integer NOT NULL CHECK (n >= 0),
  commit_sha text NOT NULL,
  passed boolean NOT NULL,
  found text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX factory_tries_build ON factory_tries (build_id, n, at);

-- Each time every build was stopped, and who let them go on.
CREATE TABLE factory_holds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id text NOT NULL REFERENCES organisations (id),
  by_id text NOT NULL REFERENCES people (id),
  at timestamptz NOT NULL DEFAULT now(),
  why text NOT NULL,
  lifted_by text REFERENCES people (id),
  lifted_at timestamptz,
  CHECK ((lifted_by IS NULL) = (lifted_at IS NULL))
);
CREATE UNIQUE INDEX factory_holds_open ON factory_holds (org_id) WHERE lifted_at IS NULL;
