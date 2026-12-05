-- Fix and Prevent (#53). After triage the architect asks the fixer for a fix and a guardrail for
-- each confirmed finding. Each proposal waits for the architect: approved (and, on a local demo
-- target, applied by closing the matching gap) or rejected with a reason. A review now runs in
-- the phases plan, test, fix and retest.

ALTER TABLE reviews DROP CONSTRAINT reviews_phase_check;
ALTER TABLE reviews ADD CONSTRAINT reviews_phase_check
  CHECK (phase IN ('plan', 'test', 'fix', 'retest'));

CREATE TABLE review_proposals (
  review_id uuid NOT NULL REFERENCES reviews (id) ON DELETE CASCADE,
  id text NOT NULL CHECK (id ~ '^p[0-9]{1,3}$'),
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  position integer NOT NULL,
  finding text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('fix', 'guardrail')),
  -- The proposal as the fixer made it: target, change (a diff or config), explanation, step.
  data jsonb NOT NULL,
  status text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'approved', 'rejected')),
  reason text CHECK (reason IS NULL OR length(reason) BETWEEN 1 AND 500),
  -- What applying it did: the gap closed on a local demo target, or why it couldn't be.
  applied jsonb,
  decided_by text REFERENCES people (id),
  decided_at timestamptz,
  PRIMARY KEY (review_id, id),
  CHECK (status <> 'rejected' OR reason IS NOT NULL)
);
