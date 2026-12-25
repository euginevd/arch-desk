-- Demo only: test runs use the owner's own Claude plan instead of the API key.
ALTER TABLE organisations ADD COLUMN tests_on_plan boolean NOT NULL DEFAULT false;
