-- 090: comments on exact words in a design. A comment is kept apart from the design, which never
-- changes for one. Its words, and the words it's on, are sealed like the design's (vault.ts).

CREATE TABLE design_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id text NOT NULL REFERENCES organisations (id),
  design_id text NOT NULL,
  -- The version it was made on. Where it sits in a later one is worked out each time (place.ts).
  version integer NOT NULL,
  heading text NOT NULL,
  -- The words it's on, or null for a whole section, and a few either side to find them by.
  quote text,
  before_words text NOT NULL,
  after_words text NOT NULL,
  -- These went with the version's own words (retention.ts).
  words_deleted boolean NOT NULL DEFAULT false,
  resolved_by text REFERENCES people (id),
  resolved_at timestamptz,
  FOREIGN KEY (design_id, version) REFERENCES design_versions (design_id, version),
  CHECK ((resolved_by IS NULL) = (resolved_at IS NULL))
);
CREATE INDEX design_comments_design ON design_comments (design_id);

-- What was said in each: the comment, then its replies.
CREATE TABLE comment_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The order they were written in. Two can share a time.
  n bigint GENERATED ALWAYS AS IDENTITY,
  comment_id uuid NOT NULL REFERENCES design_comments (id) ON DELETE CASCADE,
  -- As in design_messages: on the design's own team, or a named architect.
  side text NOT NULL CHECK (side IN ('team', 'architect')),
  words text NOT NULL CHECK (words <> ''),
  written_by text NOT NULL REFERENCES people (id),
  written_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX comment_notes_comment ON comment_notes (comment_id, n);

-- What each person has read.
CREATE TABLE comment_reads (
  person_id text NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  note_id uuid NOT NULL REFERENCES comment_notes (id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (person_id, note_id)
);

-- A comment can be resolved and opened again, and lose the design's words when the design does. It
-- goes only once everything in it is older than the organisation keeps designs for, as messages do.
CREATE FUNCTION design_comment_is_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF NOT design_is_open(OLD.design_id) AND NOT EXISTS (
      SELECT 1 FROM comment_notes n JOIN organisations o ON o.id = OLD.org_id
       WHERE n.comment_id = OLD.id AND (o.keep_designs_days IS NULL
          OR n.written_at >= now() - make_interval(days => o.keep_designs_days))) THEN
      RETURN OLD;
    END IF;
  ELSIF to_jsonb(NEW) - ARRAY['resolved_by', 'resolved_at']
      = to_jsonb(OLD) - ARRAY['resolved_by', 'resolved_at'] THEN
    RETURN NEW;
  ELSIF NEW.words_deleted AND NEW.heading = '' AND NEW.quote IS NULL AND NEW.before_words = ''
      AND NEW.after_words = ''
      AND to_jsonb(NEW) - ARRAY['heading', 'quote', 'before_words', 'after_words', 'words_deleted']
        = to_jsonb(OLD) - ARRAY['heading', 'quote', 'before_words', 'after_words', 'words_deleted']
      AND EXISTS (SELECT 1 FROM design_versions v WHERE v.design_id = OLD.design_id
                     AND v.version = OLD.version AND v.text_deleted_at IS NOT NULL) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'comment % is kept as it was made', OLD.id;
END;
$$;
CREATE TRIGGER design_comments_fixed BEFORE UPDATE OR DELETE ON design_comments
  FOR EACH ROW EXECUTE FUNCTION design_comment_is_fixed();

-- What someone wrote never changes, and goes only with the whole comment.
CREATE FUNCTION comment_note_is_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM design_comments WHERE id = OLD.comment_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION '% rows are only ever added', TG_TABLE_NAME;
END;
$$;
CREATE TRIGGER comment_notes_fixed BEFORE UPDATE OR DELETE ON comment_notes
  FOR EACH ROW EXECUTE FUNCTION comment_note_is_fixed();
