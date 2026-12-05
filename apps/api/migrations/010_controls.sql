-- Map controls (#55). The compliance mapper maps the review's findings, fixes and guardrails to
-- entries in the checked control table. The mapping is kept on the review; whether each entry is
-- met is worked out by code from the findings and approvals as they stand, when the review is read.

ALTER TABLE reviews DROP CONSTRAINT reviews_phase_check;
ALTER TABLE reviews ADD CONSTRAINT reviews_phase_check
  CHECK (phase IN ('plan', 'test', 'fix', 'retest', 'controls'));
ALTER TABLE reviews ADD COLUMN controls jsonb;
