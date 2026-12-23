-- 020: one app (#93). The customer side and the architect side are gone, and a person's roles
-- decide what they see. What the two sides knew about people moves into their roles.

-- The architect ran everything from the desk, so they start as an architect and an administrator.
INSERT INTO person_roles (person_id, org_id, role)
  SELECT p.id, o.id, r.role
    FROM people p
    CROSS JOIN (
      SELECT id FROM organisations
       ORDER BY (SELECT count(*) FROM ai_systems s WHERE s.org_id = organisations.id) DESC, id
       LIMIT 1
    ) o
    CROSS JOIN (VALUES ('named_architect'), ('administrator')) r (role)
   WHERE p.architect
     AND NOT EXISTS (SELECT 1 FROM person_roles x WHERE x.person_id = p.id);

-- Everyone from the customer side keeps what they could see: their organisation's go-live tests.
INSERT INTO person_roles (person_id, org_id, role)
  SELECT DISTINCT ON (m.person_id) m.person_id, m.org_id, 'project_team'
    FROM memberships m
   WHERE NOT EXISTS (SELECT 1 FROM person_roles x WHERE x.person_id = m.person_id)
   ORDER BY m.person_id, (m.role = 'customer_admin') DESC, m.org_id;

DROP TABLE memberships;
ALTER TABLE people DROP COLUMN architect;

-- There's one place to sign in, so a challenge doesn't name one. Open ones last five minutes.
DELETE FROM auth_challenges;
ALTER TABLE auth_challenges DROP COLUMN audience;

-- These two pages are taken out. The teams' own switches stay as they are.
DELETE FROM org_features WHERE feature IN ('essential-eight', 'trust-page');
