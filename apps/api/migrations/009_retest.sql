-- Retest (#54). After the fixes are applied the retester reruns the tests that broke, twice
-- each, with the same plan and engine version. Each finding keeps its latest retest (fixed,
-- broke or error, with the step that recorded it); the review keeps the whole run, including
-- "Retest all", which reruns the rest of the plan to check nothing else regressed.

ALTER TABLE review_findings ADD COLUMN retest jsonb;
ALTER TABLE reviews ADD COLUMN retest jsonb;
