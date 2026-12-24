-- The GitHub App an administrator made from here, which reads the organisation's private repos. One
-- each, so no organisation can read through another's. The key is sealed before it gets here
-- (crypto.ts), and never leaves the server.
CREATE TABLE github_apps (
  org_id text PRIMARY KEY REFERENCES organisations(id),
  app_id text NOT NULL,
  slug text NOT NULL,
  -- The GitHub account it belongs to. It can only be installed there.
  owner text NOT NULL,
  sealed_key text NOT NULL,
  made_by text NOT NULL REFERENCES people(id),
  made_at timestamptz NOT NULL DEFAULT now()
);
