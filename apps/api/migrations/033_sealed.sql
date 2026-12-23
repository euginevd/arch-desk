-- Designs and records are sealed before they get here (vault.ts), so the database holds words it
-- can't read. What was saved before there was a key stays as it was, and still opens.

-- Which keys have sealed something. The server and the engine stop at start unless they hold every
-- one. It's a short name made from the key, and says nothing about the key.
CREATE TABLE data_keys (
  id text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{12}$'),
  added_at timestamptz NOT NULL DEFAULT now()
);

-- Sealed words are longer than the words, so a limit on length moves to the server, which sees the
-- words themselves. "Not empty" stays here.
ALTER TABLE design_exceptions DROP CONSTRAINT design_exceptions_reason_check,
  ADD CHECK (reason <> '');
ALTER TABLE exception_fix_requests DROP CONSTRAINT exception_fix_requests_note_check,
  ADD CHECK (note <> '');
ALTER TABLE finding_claims DROP CONSTRAINT finding_claims_note_check, ADD CHECK (note <> '');
ALTER TABLE finding_marks DROP CONSTRAINT finding_marks_note_check, ADD CHECK (note <> '');
ALTER TABLE finding_questions DROP CONSTRAINT finding_questions_question_check,
  ADD CHECK (question <> '');
ALTER TABLE desk_questions DROP CONSTRAINT desk_questions_question_check,
  ADD CHECK (question <> '');
ALTER TABLE review_map_edits DROP CONSTRAINT review_map_edits_reason_check,
  ADD CHECK (reason <> '');
ALTER TABLE review_threats DROP CONSTRAINT review_threats_reason_check, ADD CHECK (reason <> '');
ALTER TABLE review_findings DROP CONSTRAINT review_findings_fix_check,
  DROP CONSTRAINT review_findings_owner_check,
  DROP CONSTRAINT review_findings_reason_check,
  ADD CHECK (fix <> ''), ADD CHECK (owner <> ''), ADD CHECK (reason <> '');
ALTER TABLE review_proposals DROP CONSTRAINT review_proposals_reason_check,
  ADD CHECK (reason <> '');
ALTER TABLE review_conditions DROP CONSTRAINT review_conditions_text_check,
  DROP CONSTRAINT review_conditions_owner_check,
  ADD CHECK (text <> ''), ADD CHECK (owner <> '');
