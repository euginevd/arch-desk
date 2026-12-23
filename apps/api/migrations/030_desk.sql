-- 030: Ask the desk (#98). Each person's own questions to the assistant, and what it answered. The
-- engine answers them as jobs, because only it has the model's key. Every read of these tables
-- names the person, so nobody sees anyone else's.

CREATE TABLE desk_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX desk_conversations_person ON desk_conversations (person_id, org_id, created_at DESC);

CREATE TABLE desk_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES desk_conversations (id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  -- Who asked, from their session. The engine reads what this person may see, and nothing else.
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  question text NOT NULL CHECK (length(question) BETWEEN 1 AND 2000),
  -- The page they were on, such as designs/D-1001. A hint, never a permission.
  page text CHECK (length(page) <= 200),
  status text NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'answered', 'failed', 'stopped')),
  -- What it looked up, in order, as the panel shows it.
  steps jsonb NOT NULL DEFAULT '[]',
  answer jsonb,
  -- Why there's no answer, in plain words.
  problem text,
  -- What it got ready for the person to confirm. The answer holds the card. This is what came of it.
  action text CHECK (action IN ('waiting', 'done', 'cancelled')),
  -- The agent and version, and the model.
  answered_by text,
  model text,
  tokens integer NOT NULL DEFAULT 0,
  asked_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  CHECK ((status = 'answered') = (answer IS NOT NULL)),
  CHECK ((status = 'waiting') = (ended_at IS NULL))
);
CREATE INDEX desk_questions_conversation ON desk_questions (conversation_id, asked_at);
CREATE INDEX desk_questions_person ON desk_questions (person_id, asked_at);
