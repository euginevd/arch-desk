-- Standards can be uploaded as well as read from a repo. An upload has no owner/name, so nothing
-- can take it for a repo and link to one.
ALTER TABLE rules_connections DROP CONSTRAINT rules_connections_repo_full_name_check;
ALTER TABLE rules_connections ADD CONSTRAINT rules_connections_repo_full_name_check
  CHECK (repo_full_name = 'Uploaded files'
    OR repo_full_name ~ '^[A-Za-z0-9-]{1,39}/[A-Za-z0-9._-]{1,100}$');
