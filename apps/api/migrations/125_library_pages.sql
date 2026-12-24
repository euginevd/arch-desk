-- The blueprints and the roadmap, read with each version of the rules, for the Architecture library.
-- Empty when the repo has none, and null for a version loaded before arch-desk read them.
ALTER TABLE rules_versions
  ADD COLUMN pages jsonb CHECK (pages IS NULL OR jsonb_typeof(pages) = 'array');
