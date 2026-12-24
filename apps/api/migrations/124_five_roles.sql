-- 124: the administrator's work is three roles now (roles.ts): the chief architect owns Governance,
-- the admin (still stored as administrator) runs Platform, and the operator runs AI operations.
-- Whoever was an administrator keeps everything they could do, by holding all three.
ALTER TABLE person_roles DROP CONSTRAINT person_roles_role_check,
  ADD CONSTRAINT person_roles_role_check CHECK (role IN (
    'project_team', 'reviewer', 'named_architect', 'chief_architect', 'administrator', 'operator',
    'rules_owner', 'risk_audit'
  ));

INSERT INTO person_roles (person_id, org_id, role)
SELECT r.person_id, r.org_id, each.role
  FROM person_roles r
 CROSS JOIN (VALUES ('chief_architect'), ('operator')) each (role)
 WHERE r.role = 'administrator'
ON CONFLICT DO NOTHING;
