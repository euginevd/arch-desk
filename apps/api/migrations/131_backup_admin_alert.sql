-- An alert for each time the backup admin signs in, once single sign-on is on (alerts.ts).
ALTER TABLE alerts DROP CONSTRAINT alerts_kind_check, ADD CONSTRAINT alerts_kind_check
  CHECK (kind IN ('queue', 'review', 'findings', 'sign-ins', 'backup-admin', 'budget'));
CREATE INDEX audit_log_backup_admin ON audit_log (org_id, at)
  WHERE action = 'auth.sign_in' AND detail @> '{"backup": true}';
