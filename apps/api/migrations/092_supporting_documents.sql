-- 092: documents that support a design, added once its draft is open. Each one's words are kept
-- beside the design's own, sealed like them, and go with it when it's sent.
ALTER TABLE solution_drafts ADD COLUMN supporting jsonb NOT NULL DEFAULT '[]';
