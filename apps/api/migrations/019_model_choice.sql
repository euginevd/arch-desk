-- 019: the model an organisation picked for its agents (#84). With no row, each agent runs on the
-- model in its own file.
CREATE TABLE model_choices (
  org_id text PRIMARY KEY REFERENCES organisations (id),
  -- { "all": "<model>", "agents": { "<agent>": "<model>" } }, either part optional.
  choice jsonb NOT NULL CHECK (jsonb_typeof(choice) = 'object'),
  set_by text NOT NULL REFERENCES people (id),
  set_at timestamptz NOT NULL DEFAULT now()
);
