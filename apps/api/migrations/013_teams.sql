-- 013: Assurance Team is an add-on an organisation switches on. The switch that was called after
-- its one job, the AI security review, now has the team's name. Its state doesn't change.
UPDATE org_features SET feature = 'assurance-team' WHERE feature = 'ai-security-review';
