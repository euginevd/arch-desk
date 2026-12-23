-- 072: the reviewer. They read every design, add findings and recommend a decision. Only a named
-- architect signs, sets conditions or sends back (roles.ts). A finding they add sits with the
-- agents' in design_findings, with their name in its body.
-- goes-back: yes

ALTER TABLE person_roles DROP CONSTRAINT person_roles_role_check,
  ADD CONSTRAINT person_roles_role_check CHECK (role IN (
    'project_team', 'reviewer', 'named_architect', 'rules_owner', 'risk_audit', 'administrator'
  ));

-- What a reviewer thinks a draft should come to. Saying it again replaces it, until it's decided.
CREATE TABLE decision_recommendations (
  decision_id text NOT NULL REFERENCES decision_records (id),
  person_id text NOT NULL REFERENCES people (id),
  org_id text NOT NULL REFERENCES organisations (id),
  result text NOT NULL CHECK (result IN ('approve', 'approve-with-conditions', 'send-back')),
  -- Sealed (vault.ts), so the server checks how long it is.
  note text NOT NULL CHECK (note <> ''),
  recommended_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (decision_id, person_id)
);
