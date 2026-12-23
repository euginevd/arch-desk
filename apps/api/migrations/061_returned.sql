-- A copy someone edited somewhere else and sent back. `returned` says which version it was copied
-- from, and each thing they changed, beside what the latest version has. It goes with the draft, and
-- is sealed like the rest of it.
ALTER TABLE solution_drafts ADD COLUMN returned jsonb;
