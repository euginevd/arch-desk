-- 025: what each call to a model used, and an organisation's monthly budget (#97). Every kind of
-- job is counted here: design reviews, go-live reviews and tests of a model.

CREATE TABLE model_usage (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  -- The job it was for: its kind, and what it works on, such as a review's id.
  kind text NOT NULL,
  ref text NOT NULL,
  -- The agent, or empty when the call wasn't one agent's.
  agent text,
  model text NOT NULL,
  input_tokens integer NOT NULL CHECK (input_tokens >= 0),
  output_tokens integer NOT NULL CHECK (output_tokens >= 0),
  -- US dollars at the price on the day, so a later price never changes what was spent. Empty when
  -- the model has no price here.
  cost_usd numeric(14, 8) CHECK (cost_usd >= 0),
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX model_usage_month ON model_usage (org_id, at);
CREATE INDEX model_usage_work ON model_usage (kind, ref);

-- With no row there's no limit.
CREATE TABLE model_budgets (
  org_id text PRIMARY KEY REFERENCES organisations (id) ON DELETE CASCADE,
  monthly_usd numeric(12, 2) NOT NULL CHECK (monthly_usd > 0),
  set_by text NOT NULL REFERENCES people (id),
  set_at timestamptz NOT NULL DEFAULT now()
);
