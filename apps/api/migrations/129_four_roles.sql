-- 129: four roles (roles.ts), and the five older ones go. In a demo, everyone moves to the nearest of
-- the four. Anywhere else, only a move that loses and adds nothing happens here. If anyone still has
-- an old role after that, this stops and lists them, because an admin has to choose for them. What
-- people did stays under their names.
ALTER TABLE person_roles DROP CONSTRAINT person_roles_role_check;

CREATE TEMP TABLE demo_orgs ON COMMIT DROP AS
SELECT id FROM organisations
 WHERE current_setting('arch_desk.demo', true) = 'on'
   AND (id = 'health-assist' OR (id = 'bank-assist' AND name = 'Bank Assist (sample)'));

-- The demo has one admin, Jordan, who signs nothing. Omar goes, and stays in the records by name.
CREATE TEMP TABLE demo_moved ON COMMIT DROP AS
SELECT DISTINCT org_id FROM person_roles
 WHERE org_id IN (SELECT id FROM demo_orgs)
   AND role IN ('reviewer', 'chief_architect', 'operator', 'rules_owner', 'risk_audit');
DELETE FROM person_roles
 WHERE org_id IN (SELECT id FROM demo_orgs)
   AND ((person_id = 'p-omar' AND role = 'operator')
     OR (person_id = 'p-jordan' AND role = 'chief_architect'));
INSERT INTO person_roles (person_id, org_id, role)
SELECT person_id, org_id, CASE role
         WHEN 'reviewer' THEN 'named_architect'
         WHEN 'operator' THEN 'administrator'
         ELSE 'lead_reviewer' END
  FROM person_roles
 WHERE org_id IN (SELECT id FROM demo_orgs)
   AND role IN ('reviewer', 'chief_architect', 'operator', 'rules_owner', 'risk_audit')
ON CONFLICT DO NOTHING;
DELETE FROM person_roles
 WHERE org_id IN (SELECT id FROM demo_orgs)
   AND role IN ('reviewer', 'chief_architect', 'operator', 'rules_owner', 'risk_audit');
INSERT INTO audit_log (org_id, action) SELECT org_id, 'demo.four-roles' FROM demo_moved;

-- A reviewer who was also the architect could do all a lead reviewer can.
INSERT INTO person_roles (person_id, org_id, role)
SELECT r.person_id, r.org_id, 'lead_reviewer'
  FROM person_roles r
  JOIN person_roles c USING (person_id, org_id)
 WHERE r.role = 'named_architect' AND c.role = 'chief_architect'
ON CONFLICT DO NOTHING;

DELETE FROM person_roles old
 USING person_roles kept
 WHERE kept.person_id = old.person_id AND kept.org_id = old.org_id
   AND ((kept.role = 'lead_reviewer'
           AND old.role IN ('named_architect', 'chief_architect', 'risk_audit'))
     OR (kept.role IN ('named_architect', 'lead_reviewer') AND old.role = 'reviewer')
     OR (kept.role = 'administrator' AND old.role = 'operator'));

-- The names are the ones People and roles showed in the version before.
DO $$
DECLARE behind text;
BEGIN
  SELECT string_agg(who, '; ' ORDER BY who) INTO behind FROM (
    SELECT p.name || ' (' || string_agg(CASE r.role
             WHEN 'reviewer' THEN 'Reviewing architect'
             WHEN 'chief_architect' THEN 'Architect'
             WHEN 'operator' THEN 'Operator'
             WHEN 'rules_owner' THEN 'Rules owner'
             ELSE 'Risk and audit' END, ', ' ORDER BY r.role)
           || CASE WHEN EXISTS (SELECT 1 FROM work_logins w WHERE w.person_id = p.id)
                THEN ', from their work login' ELSE '' END || ')' AS who
      FROM person_roles r JOIN people p ON p.id = r.person_id
     WHERE r.role IN ('reviewer', 'chief_architect', 'operator', 'rules_owner', 'risk_audit')
     GROUP BY p.id, p.name) listed;
  IF behind IS NOT NULL THEN
    RAISE EXCEPTION 'This upgrade stopped, and changed nothing. These people still have a role that this version doesn''t have: %. Start the version before again, choose another role for each one in People and roles, then upgrade. See docs/releases.md.', behind;
  END IF;
END $$;

ALTER TABLE person_roles
  ADD CONSTRAINT person_roles_role_check CHECK (role IN (
    'project_team', 'named_architect', 'lead_reviewer', 'administrator'
  ));
