-- 070: the conditions a named architect signed with, once each one has been met. The conditions
-- themselves are in the signed record, which never changes, so this only says which are done.
-- goes-back: yes

CREATE TABLE conditions_done (
  decision_id text NOT NULL REFERENCES decision_records (id),
  -- Which one, counted from 1 in the order the record has them.
  n integer NOT NULL CHECK (n > 0),
  org_id text NOT NULL REFERENCES organisations (id),
  -- What showed that it was met. Sealed (vault.ts), so the server checks how long it is.
  proof text NOT NULL CHECK (proof <> ''),
  done_by text NOT NULL REFERENCES people (id),
  done_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (decision_id, n)
);
CREATE TRIGGER conditions_done_fixed BEFORE UPDATE OR DELETE ON conditions_done
  FOR EACH ROW EXECUTE FUNCTION only_added();
