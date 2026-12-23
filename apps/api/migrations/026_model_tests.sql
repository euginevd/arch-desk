-- 026: accuracy tests of a model, run from the app (#97). How a test is going is on its job
-- (kind 'model-test', and its ref is the test's id). What it used is in model_usage.

CREATE TABLE model_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  model text NOT NULL,
  -- Reviews finished, of all it runs. Zero of zero until the engine picks it up.
  done integer NOT NULL DEFAULT 0 CHECK (done >= 0),
  total integer NOT NULL DEFAULT 0 CHECK (total >= done),
  -- Who asked last. A test that stopped and carries on is asked for again.
  asked_by text NOT NULL REFERENCES people (id),
  asked_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX model_tests_org ON model_tests (org_id, asked_at DESC);

-- Each agent's score from a finished test. The scores that come with a release are in
-- teams/architecture/scores.json, in the same shape, and both count alike.
CREATE TABLE model_scores (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  test_id uuid NOT NULL REFERENCES model_tests (id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  agent text NOT NULL,
  version text NOT NULL,
  model text NOT NULL,
  -- The whole score, checked against ScoreSchema on the way in and out.
  score jsonb NOT NULL CHECK (jsonb_typeof(score) = 'object'),
  saved_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (test_id, agent)
);
CREATE INDEX model_scores_org ON model_scores (org_id, id);
