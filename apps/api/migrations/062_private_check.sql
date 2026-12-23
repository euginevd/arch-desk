-- A turn that reads the draft against the standards before it's sent. Only its owner sees what it
-- says, and it goes when the draft does.
ALTER TABLE draft_turns ADD COLUMN checks boolean NOT NULL DEFAULT false;
