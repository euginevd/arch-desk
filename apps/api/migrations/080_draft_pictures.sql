-- 080: the pictures in a draft. Each is kept as the lighter PNG we made, sealed like the draft's words
-- (vault.ts). The file it came in is with the draft's other files, at full quality. They go when the
-- draft does: what Desk drew from one is in the design by then, as text.
CREATE TABLE draft_pictures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  position bigint GENERATED ALWAYS AS IDENTITY,
  draft_id uuid NOT NULL REFERENCES solution_drafts (id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) <= 300),
  -- The heading it was under, when it came out of a document.
  under text,
  -- Base64. Null for a kind that can't be opened.
  png text,
  -- cannot: it has to be saved as another kind first. used: Desk's drawing of it is in the design.
  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'cannot', 'reading', 'drawn', 'used', 'kept', 'failed')),
  -- What Desk drew: the diagram as text, and what it couldn't be sure of.
  drawn jsonb,
  problem text,
  agent text,
  model text,
  tokens integer NOT NULL DEFAULT 0
);
CREATE INDEX draft_pictures_draft ON draft_pictures (draft_id, position);
