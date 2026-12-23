-- 053: what a named architect and a project team write to each other on a design, and what each
-- person has read. A message changes nothing else: not the design, a finding or a decision.

CREATE TABLE design_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The order they were written in. Two can share a time.
  n bigint GENERATED ALWAYS AS IDENTITY,
  org_id text NOT NULL REFERENCES organisations (id),
  design_id text NOT NULL REFERENCES designs (id),
  -- The finding it's about, if it's about one.
  review_id uuid,
  finding_id text,
  -- Who they wrote as: someone on the design's own team, or a named architect.
  side text NOT NULL CHECK (side IN ('team', 'architect')),
  -- Sealed (vault.ts), so the server checks how long it is.
  words text NOT NULL CHECK (words <> ''),
  written_by text NOT NULL REFERENCES people (id),
  written_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (review_id, finding_id) REFERENCES design_findings (review_id, id),
  CHECK ((review_id IS NULL) = (finding_id IS NULL))
);
CREATE INDEX design_messages_design ON design_messages (design_id, n);

-- A message never changes. It can only go once it's older than the organisation keeps designs for,
-- and not while its design is being reviewed.
CREATE FUNCTION design_message_is_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT design_is_open(OLD.design_id) AND EXISTS (
    SELECT 1 FROM organisations o WHERE o.id = OLD.org_id
       AND OLD.written_at < now() - make_interval(days => o.keep_designs_days)) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION '% rows are only ever added', TG_TABLE_NAME;
END;
$$;
CREATE TRIGGER design_messages_fixed BEFORE UPDATE OR DELETE ON design_messages
  FOR EACH ROW EXECUTE FUNCTION design_message_is_fixed();

-- What each person has read in Messages, by the name messages.ts gives each one. Most aren't saved
-- anywhere as messages, so it's a name and not a reference.
CREATE TABLE message_reads (
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  message text NOT NULL CHECK (length(message) BETWEEN 1 AND 200),
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (person_id, message)
);
