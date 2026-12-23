-- What the person has done about each finding while they write the next version: fixed it, put it off,
-- or asked someone who knows. It's in the draft until the version is sent.
ALTER TABLE solution_drafts ADD COLUMN items jsonb NOT NULL DEFAULT '{}'
  CHECK (jsonb_typeof(items) = 'object');
-- The finding a turn is about, or null for a section.
ALTER TABLE draft_turns ADD COLUMN finding text CHECK (finding ~ '^F-[0-9]{2,3}$');

-- A question passed to someone else on the team. They answer on their Home, and it goes back.
CREATE TABLE draft_asks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  draft_id uuid NOT NULL REFERENCES solution_drafts (id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  finding text NOT NULL,
  title text NOT NULL,
  to_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  question text NOT NULL,
  answer text,
  asked_at timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz,
  UNIQUE (draft_id, finding)
);
CREATE INDEX draft_asks_to ON draft_asks (to_id) WHERE answered_at IS NULL;
