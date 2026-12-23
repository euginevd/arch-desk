-- 039: every agent that worked on a decision, with its version (#106), so a bad version's records can
-- be listed without opening each one. The record itself has the same list, and doesn't change.
CREATE TABLE decision_agents (
  decision_id text NOT NULL REFERENCES decision_records (id) ON DELETE CASCADE,
  -- Such as security-architect@1.1.0.
  ref text NOT NULL CHECK (ref ~ '^[a-z][a-z0-9-]*@[0-9]+\.[0-9]+\.[0-9]+$'),
  PRIMARY KEY (decision_id, ref)
);
CREATE INDEX decision_agents_ref ON decision_agents (ref);

INSERT INTO decision_agents (decision_id, ref)
  SELECT r.id, a.ref
    FROM decision_records r
    CROSS JOIN LATERAL jsonb_array_elements_text(
      CASE WHEN jsonb_typeof(r.body->'agents') = 'array' THEN r.body->'agents' ELSE '[]' END
    ) AS a (ref)
    ON CONFLICT DO NOTHING;

CREATE TRIGGER decision_agents_only_added BEFORE UPDATE OR DELETE ON decision_agents
  FOR EACH ROW EXECUTE FUNCTION only_added();
