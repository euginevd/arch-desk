-- 048: the organisation's list of systems (ARC-47). It's in the systems/ folder of the rules repo,
-- and it's read in the same sync, so one version number covers the rules and the list.
-- rules_version_is_fixed() (015) compares whole rows, so a saved list never changes either.

ALTER TABLE rules_versions
  -- The systems as they were read, checked against SystemSchema on the way in and out. Empty when
  -- the repo has no systems/ folder, and null for a version loaded before arch-desk read the list.
  ADD COLUMN systems jsonb CHECK (systems IS NULL OR jsonb_typeof(systems) = 'array'),
  -- What's wrong with the files, one plain sentence each. They don't stop the rules being used:
  -- the file is left out of the list, and the Portfolio page and the plan say so.
  ADD COLUMN system_problems jsonb NOT NULL DEFAULT '[]'
    CHECK (jsonb_typeof(system_problems) = 'array');
