-- 018: a queue for the engine, which now runs in its own container (#79). A job is claimed with a
-- lease that a live worker keeps renewing. When a worker dies its lease runs out, and another
-- worker carries on from the steps already saved.

CREATE TABLE jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  -- What sort of work, such as 'go-live-review'. A worker claims only the kinds it knows.
  kind text NOT NULL CHECK (kind ~ '^[a-z][a-z0-9-]{0,39}$'),
  -- What it works on, such as the review's id.
  ref text NOT NULL,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'done', 'stopped', 'failed')),
  -- Times it was claimed. With the worker's id it fences off a worker that lost its lease.
  attempts integer NOT NULL DEFAULT 0,
  -- Times its worker died. A job that keeps killing its worker isn't tried for ever.
  crashes integer NOT NULL DEFAULT 0,
  lease_until timestamptz,
  worker text,
  -- Why it stopped or failed, in plain words.
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  CHECK ((status = 'running') = (lease_until IS NOT NULL)),
  CHECK ((status IN ('done', 'stopped', 'failed')) = (finished_at IS NOT NULL))
);

-- One live job for each thing worked on.
CREATE UNIQUE INDEX jobs_one_active ON jobs (kind, ref) WHERE status IN ('queued', 'running');
CREATE INDEX jobs_queue ON jobs (created_at) WHERE status = 'queued';
CREATE INDEX jobs_leases ON jobs (lease_until) WHERE status = 'running';

-- What a job has finished so far. A result is saved once and never runs again.
CREATE TABLE job_steps (
  job_id uuid NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
  step text NOT NULL,
  result jsonb NOT NULL,
  -- Tries it took.
  attempts integer NOT NULL DEFAULT 1,
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (job_id, step)
);

-- Each worker says it's alive here, so the server knows whether a review can start.
CREATE TABLE engine_status (
  worker text PRIMARY KEY,
  seen_at timestamptz NOT NULL DEFAULT now(),
  has_model boolean NOT NULL
);

-- Reviews that were queued or running when the engine was still inside the server.
INSERT INTO jobs (org_id, kind, ref, created_at)
  SELECT org_id, 'go-live-review', id::text, created_at
    FROM reviews WHERE status IN ('queued', 'running');
-- The queue is the jobs table now.
DROP INDEX reviews_queue;
