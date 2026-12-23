-- The named architect who looks after a project team's designs, so the team knows whose turn it is.
-- It decides nothing: any named architect who didn't send the design in can still sign it.
ALTER TABLE project_teams ADD COLUMN architect_id text REFERENCES people (id) ON DELETE SET NULL;
