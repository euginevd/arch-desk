-- A solution design that's being put together: from files someone sent, or from a chat with Desk. It
-- becomes a version of a design when it's sent for review, and then the draft goes. Only the person
-- who started it can open it. What it says is sealed, like a design (vault.ts).
CREATE TABLE solution_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  team_id text NOT NULL REFERENCES project_teams (id) ON DELETE CASCADE,
  -- The design this is the next version of, or null for a new one.
  design_id text REFERENCES designs (id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) <= 300),
  ai_system boolean NOT NULL DEFAULT false,
  -- What the files said, less anything the person had removed. Empty when it started as a chat.
  body text NOT NULL DEFAULT '',
  -- The files as they were sent: name, sha256 and bytes.
  files jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(files) = 'array'),
  pictures boolean NOT NULL DEFAULT false,
  -- Words in the files that don't show on the page.
  unseen jsonb NOT NULL DEFAULT '[]',
  -- What's been written for each section the files didn't have.
  sections jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(sections) = 'object'),
  -- Things that look like a password or someone's details, that the person said aren't. Fingerprints.
  cleared text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX solution_drafts_person ON solution_drafts (person_id, updated_at DESC);

-- What Desk was asked to write. The engine answers each one as a job, because only it has the model.
CREATE TABLE draft_turns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  draft_id uuid NOT NULL REFERENCES solution_drafts (id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  -- The section the person was asked about, or null to fill every gap from the document.
  section text,
  said text,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'done', 'failed')),
  -- What Desk said back, and what it still needs to know.
  answer jsonb,
  problem text,
  agent text,
  model text,
  tokens integer NOT NULL DEFAULT 0,
  asked_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);
CREATE INDEX draft_turns_draft ON draft_turns (draft_id, asked_at);

-- Words in a version that seem meant for the AI reading it, for the architect who signs.
ALTER TABLE design_versions ADD COLUMN steering jsonb NOT NULL DEFAULT '[]';
