-- 041: a go-live review starts from a signed design. The system belongs to that design, the
-- review names the exact record its tests came from, the project team says when it made a fix, and
-- the decision is a record of its own that a later one can replace. Nothing old changes: a review
-- from before this has no design, and stays readable.

-- One system for each design. A system from before this has none until someone connects it.
ALTER TABLE ai_systems ADD COLUMN design_id text REFERENCES designs (id);
CREATE UNIQUE INDEX ai_systems_design ON ai_systems (design_id) WHERE design_id IS NOT NULL;

ALTER TABLE reviews
  ADD COLUMN design_id text REFERENCES designs (id),
  -- The signed record the tests come from. A review never moves to another one.
  ADD COLUMN decision_id text REFERENCES decision_records (id),
  ADD COLUMN design_version integer CHECK (design_version > 0),
  -- Where what was built isn't what the design says, and which threats nothing here can test.
  ADD COLUMN scope jsonb,
  -- The lead analyst's draft of the go-live decision. It goes stale when the evidence changes.
  ADD COLUMN draft jsonb,
  ADD CONSTRAINT reviews_design_whole CHECK (
    (design_id IS NULL) = (decision_id IS NULL) AND (design_id IS NULL) = (design_version IS NULL)
  );
CREATE INDEX reviews_design ON reviews (design_id, created_at DESC) WHERE design_id IS NOT NULL;

ALTER TABLE reviews DROP CONSTRAINT reviews_phase_check;
ALTER TABLE reviews ADD CONSTRAINT reviews_phase_check
  CHECK (phase IN ('plan', 'test', 'fix', 'retest', 'controls', 'draft'));

-- The project team's word that it made an approved fix. It doesn't change the finding: only the
-- same test holding on a retest does. A fix that didn't hold can be made again.
CREATE TABLE review_fixes_made (
  id bigserial PRIMARY KEY,
  review_id uuid NOT NULL,
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  finding text NOT NULL,
  -- What they changed, in their own words. Sealed.
  note text NOT NULL CHECK (note <> ''),
  made_by text NOT NULL REFERENCES people (id),
  made_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (review_id, finding) REFERENCES review_findings (review_id, id) ON DELETE CASCADE
);
CREATE INDEX review_fixes_made_review ON review_fixes_made (review_id, finding, made_at DESC);

-- The go-live decision is a decision record like a design's: locked once signed, and replaced only
-- by a newer one. This names the review it rests on.
ALTER TABLE decision_records ADD COLUMN go_live_review_id uuid UNIQUE REFERENCES reviews (id);
ALTER TABLE decision_records ADD CONSTRAINT decision_records_one_source
  CHECK (kind = 'go-live' OR go_live_review_id IS NULL);

-- A signed review was read only already. So is everything it rests on. When the review itself goes
-- with its organisation, its rows go too.
CREATE FUNCTION signed_review_parts_are_locked() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM reviews
              WHERE status = 'signed'
                AND id = CASE TG_OP WHEN 'INSERT' THEN NEW.review_id ELSE OLD.review_id END) THEN
    RAISE EXCEPTION 'a signed go-live review and its evidence are locked';
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
CREATE TRIGGER review_threats_locked BEFORE INSERT OR UPDATE OR DELETE ON review_threats
  FOR EACH ROW EXECUTE FUNCTION signed_review_parts_are_locked();
CREATE TRIGGER review_findings_locked BEFORE INSERT OR UPDATE OR DELETE ON review_findings
  FOR EACH ROW EXECUTE FUNCTION signed_review_parts_are_locked();
CREATE TRIGGER review_proposals_locked BEFORE INSERT OR UPDATE OR DELETE ON review_proposals
  FOR EACH ROW EXECUTE FUNCTION signed_review_parts_are_locked();
CREATE TRIGGER review_fixes_made_locked BEFORE INSERT OR UPDATE OR DELETE ON review_fixes_made
  FOR EACH ROW EXECUTE FUNCTION signed_review_parts_are_locked();
-- Its pack is kept exactly as issued.
CREATE FUNCTION review_pack_is_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'an issued evidence pack never changes';
END;
$$;
CREATE TRIGGER review_packs_fixed BEFORE UPDATE ON review_packs
  FOR EACH ROW EXECUTE FUNCTION review_pack_is_fixed();
