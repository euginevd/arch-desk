-- One piece of writing help on a draft: a short note to write up, or a gap to suggest an answer for.
-- It's here only while the engine works on it. The person's words and the answer are sealed, and the
-- row goes as soon as the answer has been handed over.
CREATE TABLE draft_helps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  draft_id uuid NOT NULL REFERENCES solution_drafts (id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  section text NOT NULL,
  note text,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'done', 'failed')),
  answer jsonb,
  problem text,
  asked_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX draft_helps_draft ON draft_helps (draft_id);
