-- An administrator's word that they've read what a model provider keeps, and that their agreement
-- with it suits. No design is sent to a provider before that (provider-terms.ts). `terms` is the
-- day the facts were checked, so facts that change are read again.
CREATE TABLE provider_confirmations (
  org_id text NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  provider text NOT NULL,
  terms text NOT NULL,
  confirmed_by text NOT NULL REFERENCES people (id),
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, provider, terms)
);
