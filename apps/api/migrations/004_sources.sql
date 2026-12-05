-- AI systems and their sources (#47). A system's first source is a GitHub repository, read only
-- through the GitHub App installed on it. An optional second source is a test endpoint: its
-- origin, its test profile and a test identity token, kept encrypted. The architect approves
-- each endpoint before it can be tested: approved endpoints are the reviewer's allowlist.

-- The fixed target list (#46) and the never-used URL columns give way to the sources below.
ALTER TABLE ai_systems
  DROP COLUMN review_target,
  DROP COLUMN repo_url,
  DROP COLUMN endpoint_url;

ALTER TABLE ai_systems
  ADD COLUMN added_by text REFERENCES people (id),
  -- owner/name on GitHub.
  ADD COLUMN repo_full_name text
    CHECK (repo_full_name ~ '^[A-Za-z0-9-]{1,39}/[A-Za-z0-9._-]{1,100}$'),
  -- The branch, tag or commit to review. Each review records the commit it read.
  ADD COLUMN repo_ref text,
  ADD COLUMN repo_installation_id bigint,
  ADD COLUMN repo_connected_by text REFERENCES people (id),
  ADD COLUMN repo_connected_at timestamptz,
  ADD CONSTRAINT ai_systems_repo_whole CHECK (
    (repo_full_name IS NULL) = (repo_ref IS NULL)
    AND (repo_full_name IS NULL) = (repo_installation_id IS NULL)
  );

-- At most one test endpoint per system. Any change to it waits for the architect again.
CREATE TABLE system_endpoints (
  system_id text PRIMARY KEY REFERENCES ai_systems (id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  -- A bare http(s) origin. The reviewer calls only the two review routes on it.
  base_url text NOT NULL CHECK (base_url ~ '^https?://[^/?#@]+$'),
  -- The fixed tests' fixtures for this kind of system (packages/review, targets.ts).
  test_profile text NOT NULL,
  -- The test identity, sealed with ENDPOINT_KEY. Never returned by the API or logged.
  token_ciphertext text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved')),
  added_by text NOT NULL REFERENCES people (id),
  added_at timestamptz NOT NULL DEFAULT now(),
  approved_by text REFERENCES people (id),
  approved_at timestamptz,
  CHECK ((status = 'approved') = (approved_by IS NOT NULL AND approved_at IS NOT NULL))
);
CREATE INDEX system_endpoints_org ON system_endpoints (org_id);

-- What each review read: the repository and the commit, alongside the endpoint (target).
ALTER TABLE reviews
  ADD COLUMN repo_full_name text,
  ADD COLUMN commit_sha text CHECK (commit_sha ~ '^[0-9a-f]{40}$');
