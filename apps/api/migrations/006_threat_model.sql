-- The threat model (#50). A review now runs in phases: plan (Scope and the threat model), then
-- test once the architect has accepted the plan. Each threat is kept with the architect's call
-- on it: accepted, edited, or dropped, with who, when and why.

ALTER TABLE reviews DROP CONSTRAINT reviews_status_check;
ALTER TABLE reviews ADD CONSTRAINT reviews_status_check CHECK (status IN (
  'draft', 'queued', 'running', 'waiting_for_plan', 'waiting_for_sign_off', 'signed', 'stopped',
  'failed'
));

ALTER TABLE reviews
  ADD COLUMN phase text NOT NULL DEFAULT 'plan' CHECK (phase IN ('plan', 'test')),
  ADD COLUMN threat_summary text,
  -- Made from the accepted threats when the architect accepts the plan.
  ADD COLUMN test_plan jsonb;

-- Reviews from before phases ran in one go.
UPDATE reviews SET phase = 'test';

CREATE TABLE review_threats (
  review_id uuid NOT NULL REFERENCES reviews (id) ON DELETE CASCADE,
  id text NOT NULL CHECK (id ~ '^t[0-9]{1,3}$'),
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  position integer NOT NULL,
  -- The threat as it stands: the modeller's, with the architect's edits.
  data jsonb NOT NULL,
  status text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'accepted', 'dropped')),
  edited boolean NOT NULL DEFAULT false,
  decided_by text REFERENCES people (id),
  decided_at timestamptz,
  reason text CHECK (reason IS NULL OR length(reason) BETWEEN 1 AND 500),
  PRIMARY KEY (review_id, id)
);
