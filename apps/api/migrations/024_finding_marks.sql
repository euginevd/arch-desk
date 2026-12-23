-- 024: a named architect marks a finding right or wrong, and records what the agents missed
-- (#100). This is feedback on the agents. It never changes the finding or the decision.

CREATE SEQUENCE miss_numbers;

CREATE TABLE finding_marks (
  review_id uuid NOT NULL,
  finding_id text NOT NULL,
  is_right boolean NOT NULL,
  note text CHECK (length(note) BETWEEN 1 AND 1000),
  marked_by text NOT NULL REFERENCES people (id),
  marked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (review_id, finding_id),
  FOREIGN KEY (review_id, finding_id) REFERENCES design_findings (review_id, id),
  -- Wrong needs a reason, or nobody can learn from it.
  CHECK (is_right OR note IS NOT NULL)
);

CREATE TABLE missed_problems (
  id text PRIMARY KEY DEFAULT 'M-' || lpad(nextval('miss_numbers')::text, 4, '0'),
  org_id text NOT NULL REFERENCES organisations (id),
  review_id uuid NOT NULL REFERENCES design_reviews (id),
  -- Empty when no rule covers it, which may mean a rule is missing.
  rule text,
  level text NOT NULL CHECK (level IN ('high', 'medium', 'low')),
  -- The architect that should have found it.
  agent text NOT NULL,
  title text NOT NULL,
  -- "where" is a word SQL keeps for itself.
  place text NOT NULL,
  quote text NOT NULL,
  why text NOT NULL,
  fix text,
  recorded_by text NOT NULL REFERENCES people (id),
  recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX missed_problems_org ON missed_problems (org_id, recorded_at DESC);
CREATE INDEX missed_problems_review ON missed_problems (review_id);
CREATE TRIGGER missed_problems_only_added BEFORE UPDATE OR DELETE ON missed_problems
  FOR EACH ROW EXECUTE FUNCTION only_added();
