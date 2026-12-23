-- Whether people can copy the solution design template's prompt, to use in the AI tool their
-- organisation approves. An administrator can turn it off.
ALTER TABLE organisations ADD COLUMN copy_prompt boolean NOT NULL DEFAULT true;
