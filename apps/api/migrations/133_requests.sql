-- 133: the early architecture check (docs/requests.md), and the two roles that only it has.
ALTER TABLE person_roles DROP CONSTRAINT person_roles_role_check,
  ADD CONSTRAINT person_roles_role_check CHECK (role IN (
    'requester', 'sponsor', 'project_team', 'named_architect', 'lead_reviewer', 'administrator'
  ));

CREATE SEQUENCE request_numbers;

CREATE TABLE requests (
  id text PRIMARY KEY DEFAULT 'R-' || lpad(nextval('request_numbers')::text, 4, '0'),
  org_id text NOT NULL REFERENCES organisations (id),
  -- open: still theirs. reused: they'll use what's there. sent: the sponsor has it.
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reused', 'sent', 'decided')),
  kind text NOT NULL CHECK (kind IN ('new', 'upgrade', 'tool', 'service', 'replacement')),
  -- The version of the rules it was checked against.
  rules_version integer NOT NULL,
  -- The request in their words, and the page. Both sealed.
  words text NOT NULL,
  -- What it's called, once the desk has read it. Sealed.
  title text,
  page jsonb NOT NULL,
  -- Picked from short lists, so there's nothing in them to seal.
  answers jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(answers) = 'object'),
  asked_by text NOT NULL REFERENCES people (id),
  asked_at timestamptz NOT NULL DEFAULT now(),
  -- Who they named while they talked. It isn't sent to anyone yet.
  named_sponsor text REFERENCES people (id),
  -- Who it was sent to. They back it or don't, and nobody else can.
  sponsor_id text REFERENCES people (id),
  result text CHECK (result IN ('go-ahead', 'use-existing', 'not-now')),
  reasons text,
  decided_at timestamptz,
  -- The page as decided, byte for byte, and its fingerprint.
  issued text,
  sha256 text CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  FOREIGN KEY (org_id, rules_version) REFERENCES rules_versions (org_id, number),
  CHECK (sponsor_id <> asked_by),
  CHECK ((status IN ('sent', 'decided')) = (sponsor_id IS NOT NULL)),
  CHECK ((status = 'decided') = (issued IS NOT NULL AND sha256 IS NOT NULL AND result IS NOT NULL
    AND reasons IS NOT NULL AND decided_at IS NOT NULL))
);
CREATE INDEX requests_org ON requests (org_id, asked_at DESC);

-- The talk that filled it in: what they said, and what the desk said back. Both sealed. Only its author sees it.
CREATE TABLE request_turns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id text NOT NULL REFERENCES requests (id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  said text NOT NULL,
  reply text,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'done', 'failed')),
  problem text,
  answered_by text,
  model text,
  tokens integer NOT NULL DEFAULT 0,
  asked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ended_at timestamptz
);
CREATE INDEX request_turns_request ON request_turns (request_id, asked_at);
-- One at a time.
CREATE UNIQUE INDEX request_turns_waiting ON request_turns (request_id) WHERE status = 'waiting';

-- A decided page never changes.
CREATE FUNCTION request_is_locked() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'decided requests are kept';
  END IF;
  IF OLD.status = 'decided' THEN
    RAISE EXCEPTION 'request % is decided and locked', OLD.id;
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
CREATE TRIGGER requests_locked BEFORE UPDATE OR DELETE ON requests
  FOR EACH ROW EXECUTE FUNCTION request_is_locked();
CREATE TRIGGER requests_no_truncate BEFORE TRUNCATE ON requests
  FOR EACH STATEMENT EXECUTE FUNCTION request_is_locked();
