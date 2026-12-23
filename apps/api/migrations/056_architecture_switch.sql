-- Each of the three products has its own switch now, so Architecture gets one too. It's on for every
-- organisation there is, and for each new one until someone turns it off.
INSERT INTO org_features (org_id, feature)
SELECT id, 'architecture-team' FROM organisations
ON CONFLICT DO NOTHING;

CREATE FUNCTION architecture_starts_on() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO org_features (org_id, feature) VALUES (NEW.id, 'architecture-team')
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;

CREATE TRIGGER architecture_starts_on AFTER INSERT ON organisations
  FOR EACH ROW EXECUTE FUNCTION architecture_starts_on();
