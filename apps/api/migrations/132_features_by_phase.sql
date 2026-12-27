-- Six features lost their switch and are always on (features.ts), so a choice kept for one goes.
-- The audit log keeps who switched it. A phase's own switch is a row here too, by the phase's id.
DELETE FROM org_features
WHERE feature IN ('comments', 'templates', 'design-search', 'auditor-pack', 'model-evaluations',
  'model-choice');
