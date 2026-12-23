-- goes-back: yes
-- 046: a full threat model of a reviewed design (#114). A named architect asks, the engine writes
-- it, and it's kept with the version of the design it's about. Asking again before the decision
-- adds a new one. A finished one never changes: the decision only puts its own id on it.
CREATE SEQUENCE threat_model_numbers;
CREATE TABLE threat_models (
  id text PRIMARY KEY DEFAULT 'TM-' || lpad(nextval('threat_model_numbers')::text, 4, '0'),
  org_id text NOT NULL REFERENCES organisations (id),
  review_id uuid NOT NULL REFERENCES design_reviews (id),
  design_id text NOT NULL,
  design_version integer NOT NULL,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'done', 'failed')),
  asked_by text NOT NULL REFERENCES people (id),
  asked_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  -- The agent with its version, and the model that answered.
  agent text,
  model text,
  -- The threat model as it was written, sealed, and its fingerprint.
  body text,
  sha256 text CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  -- The same as a page to download, sealed.
  html text,
  -- Why there isn't one, in plain words.
  problem text,
  -- The decision that locked it. Empty for one written after the decision, which stands alone.
  decision_id text UNIQUE REFERENCES decision_records (id),
  FOREIGN KEY (design_id, design_version) REFERENCES design_versions (design_id, version),
  CHECK ((status = 'waiting') = (ended_at IS NULL)),
  CHECK ((status = 'done') = (body IS NOT NULL AND sha256 IS NOT NULL AND html IS NOT NULL)),
  CHECK (decision_id IS NULL OR status = 'done')
);
CREATE INDEX threat_models_design ON threat_models (design_id, design_version);
CREATE UNIQUE INDEX threat_models_one_at_a_time ON threat_models (review_id)
  WHERE status = 'waiting';

CREATE FUNCTION threat_model_is_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'waiting' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'done' AND OLD.decision_id IS NULL
     AND NEW.decision_id IS NOT NULL
     AND to_jsonb(NEW) - 'decision_id' = to_jsonb(OLD) - 'decision_id' THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'threat models never change once they are written';
END;
$$;
CREATE TRIGGER threat_models_fixed BEFORE UPDATE OR DELETE ON threat_models
  FOR EACH ROW EXECUTE FUNCTION threat_model_is_fixed();
CREATE TRIGGER threat_models_no_truncate BEFORE TRUNCATE ON threat_models
  FOR EACH STATEMENT EXECUTE FUNCTION threat_model_is_fixed();
