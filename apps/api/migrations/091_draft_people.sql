-- 091: who else can open a draft. The person who started it picks them from its own team, and only
-- that person can send it, delete it or change who's on it. Leaving the team shuts them out too.
CREATE TABLE draft_people (
  draft_id uuid NOT NULL REFERENCES solution_drafts (id) ON DELETE CASCADE,
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (draft_id, person_id)
);
CREATE INDEX draft_people_person ON draft_people (person_id);

-- Who passed a question on. Null is the person who started the draft: nobody else could, before this.
ALTER TABLE draft_asks ADD COLUMN by_id text REFERENCES people (id) ON DELETE SET NULL;
