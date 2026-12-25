-- 129: four roles (roles.ts). A lead reviewer does all a reviewer does, and looks after Governance. The
-- admin runs AI operations as well as Platform. The old roles stay for whoever holds one, and can't be
-- given to anyone else. Only a move that changes nothing a person can do happens here. An admin
-- decides the rest.
ALTER TABLE person_roles DROP CONSTRAINT person_roles_role_check,
  ADD CONSTRAINT person_roles_role_check CHECK (role IN (
    'project_team', 'named_architect', 'lead_reviewer', 'administrator',
    'reviewer', 'chief_architect', 'operator', 'rules_owner', 'risk_audit'
  ));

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
   AND ((kept.role = 'lead_reviewer' AND old.role IN ('named_architect', 'chief_architect'))
     OR (kept.role IN ('named_architect', 'lead_reviewer') AND old.role = 'reviewer')
     OR (kept.role = 'administrator' AND old.role = 'operator'));
