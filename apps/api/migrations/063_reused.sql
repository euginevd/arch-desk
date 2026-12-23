-- The signed design a draft was started from, and its version. The words are the draft's own from
-- then on, and the person checks each section before it's sent.
ALTER TABLE solution_drafts ADD COLUMN reused_id text REFERENCES designs (id) ON DELETE SET NULL;
ALTER TABLE solution_drafts ADD COLUMN reused_version integer;
