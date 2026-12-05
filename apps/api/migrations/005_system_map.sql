-- The system map (#49): what the mapper read from the repository, as the architect last
-- corrected it. The AI bill of materials is built from it on request. Each correction keeps the
-- map before and after it, who made it and why.

ALTER TABLE reviews
  ADD COLUMN system_map jsonb,
  ADD COLUMN map_updated_at timestamptz;

CREATE TABLE review_map_edits (
  id bigserial PRIMARY KEY,
  review_id uuid NOT NULL REFERENCES reviews (id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  edited_by text NOT NULL REFERENCES people (id),
  edited_at timestamptz NOT NULL DEFAULT now(),
  reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 500),
  before jsonb NOT NULL,
  after jsonb NOT NULL
);

CREATE INDEX review_map_edits_review ON review_map_edits (review_id, edited_at);
