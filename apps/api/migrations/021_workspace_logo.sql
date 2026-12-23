-- 021: the organisation's own logo (#93). A small picture, checked by its first bytes.
CREATE TABLE workspace_logos (
  org_id text PRIMARY KEY REFERENCES organisations (id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('image/png', 'image/jpeg', 'image/webp')),
  bytes bytea NOT NULL CHECK (length(bytes) BETWEEN 1 AND 262144),
  -- Its fingerprint, so a browser knows when it has changed.
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  set_by text NOT NULL REFERENCES people (id),
  set_at timestamptz NOT NULL DEFAULT now()
);
