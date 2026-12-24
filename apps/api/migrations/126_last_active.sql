-- People and roles shows when each person was last active: their newest entry in the audit log.
CREATE INDEX audit_log_actor ON audit_log (actor_id, at DESC);
