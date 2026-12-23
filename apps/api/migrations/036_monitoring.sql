-- 036: what the administrator watches (#105): failed sign-ins, a heartbeat for uptime, and alerts.
-- Each holds ids and counts, and never a design's words.

-- One row for each sign-in that failed. Nothing about who tried is kept: the audit log has that.
CREATE TABLE IF NOT EXISTS sign_in_failures (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Empty when nobody could tell whose sign-in it was, such as an unknown passkey.
  org_id text REFERENCES organisations (id) ON DELETE CASCADE,
  method text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sign_in_failures_at ON sign_in_failures (at);

-- A minute in which a part of the app could reach the database. Two servers share a row.
CREATE TABLE heartbeats (
  part text NOT NULL CHECK (part IN ('server', 'engine')),
  minute timestamptz NOT NULL,
  PRIMARY KEY (part, minute)
);

-- Something an administrator should look at. It stays open until its cause has gone.
CREATE TABLE alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('queue', 'review', 'findings', 'sign-ins', 'budget')),
  -- What it's about, such as one agent. The same thing opens one alert at a time.
  subject text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}',
  opened_at timestamptz NOT NULL DEFAULT now(),
  -- An administrator dealt with it. It's hidden from then on, and can't open again until it closes.
  handled_at timestamptz,
  handled_by text REFERENCES people (id) ON DELETE SET NULL,
  -- The cause has gone.
  closed_at timestamptz
);
-- With two servers checking at once, only one of them opens it.
CREATE UNIQUE INDEX alerts_one_open ON alerts (org_id, kind, subject) WHERE closed_at IS NULL;
