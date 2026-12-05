-- The architect's real sign-in: passkeys. A passkey's private key never leaves the person's
-- device; the desk keeps only its public key and signature counter. The first passkey is added
-- through a one-time enrolment link that only someone with a shell on the server can make.

CREATE TABLE passkeys (
  -- The credential id, base64url, as the browser sends it.
  id text PRIMARY KEY,
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  public_key bytea NOT NULL,
  counter bigint NOT NULL DEFAULT 0,
  transports jsonb NOT NULL DEFAULT '[]',
  -- 'singleDevice' or 'multiDevice' (synced), and whether it is backed up.
  device_type text NOT NULL,
  backed_up boolean NOT NULL,
  label text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);
CREATE INDEX passkeys_person ON passkeys (person_id);

-- A one-time link to add a passkey. Only the token's hash is kept.
CREATE TABLE enrolments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- A challenge the browser must sign, used once and only within a few minutes.
CREATE TABLE auth_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  audience text NOT NULL CHECK (audience IN ('app', 'desk')),
  purpose text NOT NULL CHECK (purpose IN ('sign_in', 'enrol')),
  challenge text NOT NULL,
  enrolment_id uuid REFERENCES enrolments (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
