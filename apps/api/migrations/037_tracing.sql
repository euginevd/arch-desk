-- 037: one id that follows a design through the queue (NFR-05), how long work has waited, and why
-- it ended (#105).

ALTER TABLE jobs
  -- The design's trace id, so the server's log lines and the engine's join up.
  ADD COLUMN trace_id text,
  -- When it last joined the queue. Work that stopped and carries on waits from then.
  ADD COLUMN queued_at timestamptz NOT NULL DEFAULT now(),
  -- failed: it didn't finish. limit: it reached one. Empty when it went well, or a person stopped it.
  ADD COLUMN trouble text CHECK (trouble IN ('failed', 'limit'));

UPDATE jobs SET queued_at = created_at;
UPDATE jobs j SET trace_id = d.trace_id
  FROM design_reviews r JOIN designs d ON d.id = r.design_id
 WHERE j.kind = 'design-review' AND j.ref = r.id::text;
UPDATE jobs SET trace_id = replace(ref, '-', '') WHERE trace_id IS NULL;
CREATE INDEX jobs_trouble ON jobs (org_id, finished_at) WHERE trouble IS NOT NULL;
