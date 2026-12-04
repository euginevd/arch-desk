-- Each saved note and step records the agent card and version it ran on (#58). The review
-- itself already records its method version.
ALTER TABLE review_events ADD COLUMN agent text;
ALTER TABLE review_events ADD COLUMN agent_version text;
