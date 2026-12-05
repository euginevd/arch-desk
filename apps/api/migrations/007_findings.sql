-- Findings (#52): one for each test that broke, made when the tests finish. The architect
-- triages each one: confirmed (with a fix and an owner, shown on the customer's Actions page),
-- a false positive (with a reason, never shown to the customer), or an accepted risk (with an
-- owner and an expiry, on the risk register).

CREATE TABLE review_findings (
  review_id uuid NOT NULL REFERENCES reviews (id) ON DELETE CASCADE,
  id text NOT NULL CHECK (id ~ '^f[0-9]{1,3}$'),
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  position integer NOT NULL,
  -- The finding as the tests made it: test, title, threats, evidence and so on.
  data jsonb NOT NULL,
  severity text NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low', 'info')),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'confirmed', 'false_positive', 'accepted_risk')),
  fix text CHECK (fix IS NULL OR length(fix) BETWEEN 1 AND 1000),
  owner text CHECK (owner IS NULL OR length(owner) BETWEEN 1 AND 120),
  expires_on date,
  reason text CHECK (reason IS NULL OR length(reason) BETWEEN 1 AND 500),
  decided_by text REFERENCES people (id),
  decided_at timestamptz,
  PRIMARY KEY (review_id, id),
  CHECK (status <> 'false_positive' OR reason IS NOT NULL),
  CHECK (status <> 'confirmed' OR (fix IS NOT NULL AND owner IS NOT NULL)),
  CHECK (status <> 'accepted_risk' OR (owner IS NOT NULL AND expires_on IS NOT NULL AND reason IS NOT NULL))
);

CREATE INDEX review_findings_org ON review_findings (org_id, status);
