-- 031: single sign-on beside passkeys (#103). The organisation's own provider, such as Microsoft
-- Entra ID, says who someone is and which roles they have.

-- A person who signs in with their work login. While they have a row here, their roles come from
-- the provider at each sign-in, and they have no passkey. Matched by the tenant and the person's
-- id in it, never by email: an email can change, or be given to someone else.
CREATE TABLE work_logins (
  -- The Entra tenant id. For another provider, its issuer address.
  tenant text NOT NULL,
  -- The object id (oid) in that tenant. For another provider, its subject (sub).
  subject text NOT NULL,
  person_id text NOT NULL UNIQUE REFERENCES people (id) ON DELETE CASCADE,
  -- The name they sign in with there, to fill in for them. It never decides anything.
  username text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant, subject)
);

-- A trip to the provider that hasn't come back yet. It's used once, within a few minutes, and only
-- by the browser that began it.
CREATE TABLE sso_attempts (
  state_hash text PRIMARY KEY,
  browser_hash text NOT NULL,
  nonce text NOT NULL,
  code_verifier text NOT NULL,
  -- Who has to come back, when someone signs in again to sign a decision.
  person_id text REFERENCES people (id) ON DELETE CASCADE,
  -- The one-time link this began from, which ties a person already here to their work login.
  enrolment_id uuid REFERENCES enrolments (id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX sso_attempts_expiry ON sso_attempts (expires_at);
