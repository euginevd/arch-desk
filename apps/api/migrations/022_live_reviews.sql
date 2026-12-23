-- 022: findings while a review runs, a project team's word that one is fixed, and questions to an
-- agent about one (#95).

-- What each of the four architects handed over: its findings, and one line on what it checked.
-- The findings here are provisional. The joined draft replaces them, and they're cleared then.
ALTER TABLE design_reviews
  ADD COLUMN answers jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(answers) = 'array');

-- The project team says a finding is fixed. It's only their word, so it's kept apart from the
-- finding, which doesn't change. The next version's review checks it.
CREATE TABLE finding_claims (
  review_id uuid NOT NULL,
  finding_id text NOT NULL,
  note text NOT NULL CHECK (length(note) BETWEEN 1 AND 1000),
  claimed_by text NOT NULL REFERENCES people (id),
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (review_id, finding_id),
  FOREIGN KEY (review_id, finding_id) REFERENCES design_findings (review_id, id)
);

-- A question to one of the agents that raised a finding, and its answer. The engine answers it.
CREATE TABLE finding_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id text NOT NULL REFERENCES organisations (id),
  review_id uuid NOT NULL,
  finding_id text NOT NULL,
  about text NOT NULL CHECK (about IN ('why', 'fix')),
  -- The person's own words, if they added any.
  question text CHECK (length(question) BETWEEN 1 AND 500),
  -- The agent asked, by name. The version that answered goes in answered_by.
  agent text NOT NULL,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'answered', 'failed')),
  answer text,
  problem text,
  answered_by text,
  model text,
  tokens integer NOT NULL DEFAULT 0,
  asked_by text NOT NULL REFERENCES people (id),
  asked_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  FOREIGN KEY (review_id, finding_id) REFERENCES design_findings (review_id, id),
  CHECK ((status = 'answered') = (answer IS NOT NULL)),
  CHECK ((status = 'failed') = (problem IS NOT NULL)),
  CHECK ((status = 'waiting') = (ended_at IS NULL))
);
CREATE INDEX finding_questions_finding ON finding_questions (review_id, finding_id, asked_at);
-- One question at a time on each finding.
CREATE UNIQUE INDEX finding_questions_one_waiting ON finding_questions (review_id, finding_id)
  WHERE status = 'waiting';
