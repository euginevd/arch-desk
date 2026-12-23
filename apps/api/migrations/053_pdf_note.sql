-- Why the architects read only the words of a PDF and not its pages, or null when they had both.
ALTER TABLE design_reviews ADD COLUMN pdf_note text;

-- What looked meant for the AI is quoted from the text, so it goes when the text does.
CREATE OR REPLACE FUNCTION design_version_is_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.text_deleted_at IS NULL AND NEW.text_deleted_at IS NOT NULL
     AND NEW.body = '' AND NEW.parts = '{}' AND NEW.steering = '[]'
     AND to_jsonb(NEW) - ARRAY['body', 'parts', 'steering', 'text_deleted_at']
       = to_jsonb(OLD) - ARRAY['body', 'parts', 'steering', 'text_deleted_at'] THEN
    IF design_is_open(OLD.design_id) THEN
      RAISE EXCEPTION 'design % is still being reviewed', OLD.design_id;
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION '% rows are only ever added', TG_TABLE_NAME;
END;
$$;
