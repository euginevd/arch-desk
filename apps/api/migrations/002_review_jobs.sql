-- Reviews run as background jobs on this database (#46). A review is queued by the desk, claimed
-- by the runner, and each note and trace step is saved as it happens, for the desk to stream.

-- Which allowlisted review target a system is tested at. The id must be one the engine knows
-- (packages/engine, targets.ts); the API checks it. Never a URL.
ALTER TABLE ai_systems ADD COLUMN review_target text;

ALTER TABLE reviews DROP CONSTRAINT reviews_status_check;
ALTER TABLE reviews ADD CONSTRAINT reviews_status_check CHECK (status IN (
  'draft', 'queued', 'running', 'waiting_for_sign_off', 'signed', 'stopped', 'failed'
));

ALTER TABLE reviews
  ADD COLUMN target text,
  ADD COLUMN model text,
  -- Set by the stop button. The runner checks it while the review runs.
  ADD COLUMN stop_requested boolean NOT NULL DEFAULT false,
  -- Why a review stopped or failed, in plain words.
  ADD COLUMN reason text,
  ADD COLUMN tokens integer NOT NULL DEFAULT 0,
  -- The reviewer's proposed go-live decision. The architect signs off in decisions.
  ADD COLUMN proposed jsonb,
  -- The whole trace, checked against the engine's trace schema.
  ADD COLUMN trace jsonb,
  ADD COLUMN started_at timestamptz,
  ADD COLUMN finished_at timestamptz;

-- One review per system at a time.
CREATE UNIQUE INDEX reviews_one_active ON reviews (system_id) WHERE status IN ('queued', 'running');
CREATE INDEX reviews_queue ON reviews (created_at) WHERE status = 'queued';

-- What the review did, in order: the reviewer's notes, each trace step, and status changes.
CREATE TABLE review_events (
  review_id uuid NOT NULL REFERENCES reviews (id) ON DELETE CASCADE,
  seq integer NOT NULL,
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('note', 'step', 'status')),
  data jsonb NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (review_id, seq)
);
