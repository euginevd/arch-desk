-- An uploaded design written into the template. `rewrite` has the document as it came, where each
-- piece of it went and what was left out. It goes with the draft, and is sealed like the rest of it.
ALTER TABLE solution_drafts ADD COLUMN rewrite jsonb;
-- The version of the template the draft is in, or null for one that follows no template.
ALTER TABLE solution_drafts ADD COLUMN template text;
-- A turn that writes the whole document again, not one section.
ALTER TABLE draft_turns ADD COLUMN rewrites boolean NOT NULL DEFAULT false;
