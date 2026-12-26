-- 133: the early architecture check (docs/ideas.md), and the role for people who only check ideas.
ALTER TABLE person_roles DROP CONSTRAINT person_roles_role_check,
  ADD CONSTRAINT person_roles_role_check CHECK (role IN (
    'business_user', 'project_team', 'named_architect', 'lead_reviewer', 'administrator'
  ));

CREATE SEQUENCE idea_numbers;

CREATE TABLE ideas (
  id text PRIMARY KEY DEFAULT 'I-' || lpad(nextval('idea_numbers')::text, 4, '0'),
  org_id text NOT NULL REFERENCES organisations (id),
  -- open: still theirs. reused: they'll use what's there. sent: the sponsor has it.
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reused', 'sent', 'decided')),
  -- The version of the rules it was checked against.
  rules_version integer NOT NULL,
  -- The idea in their words, and the page. Both sealed.
  words text NOT NULL,
  page jsonb NOT NULL,
  -- Picked from short lists, so there's nothing in them to seal.
  answers jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(answers) = 'object'),
  asked_by text NOT NULL REFERENCES people (id),
  asked_at timestamptz NOT NULL DEFAULT now(),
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
CREATE INDEX ideas_org ON ideas (org_id, asked_at DESC);

-- A decided page never changes.
CREATE FUNCTION idea_is_locked() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'decided ideas are kept';
  END IF;
  IF OLD.status = 'decided' THEN
    RAISE EXCEPTION 'idea % is decided and locked', OLD.id;
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
CREATE TRIGGER ideas_locked BEFORE UPDATE OR DELETE ON ideas
  FOR EACH ROW EXECUTE FUNCTION idea_is_locked();
CREATE TRIGGER ideas_no_truncate BEFORE TRUNCATE ON ideas
  FOR EACH STATEMENT EXECUTE FUNCTION idea_is_locked();
