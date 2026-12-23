-- 014: the five roles (#82). What each one can see and do is in roles.ts. A person can hold more
-- than one, and nobody signs a design they submitted, whatever roles they hold.

CREATE TABLE person_roles (
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN (
    'project_team', 'named_architect', 'rules_owner', 'risk_audit', 'administrator'
  )),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (person_id, org_id, role)
);

-- A project team sees its own designs, and no other team's.
CREATE TABLE project_teams (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{2,60}$'),
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, name)
);

CREATE TABLE project_team_members (
  team_id text NOT NULL REFERENCES project_teams (id) ON DELETE CASCADE,
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  PRIMARY KEY (team_id, person_id)
);
