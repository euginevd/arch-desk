-- 137: what someone told the desk that their first message didn't say, one short fact each. Sealed.
-- They see it before they send the request, and so does everyone who can read it after that.
ALTER TABLE requests ADD COLUMN facts jsonb;
