# Contributing

The rules are the same for people and coding agents, and they're in [AGENTS.md](AGENTS.md). This is the short version.

1. Start from an issue, except for a typo.
2. Branch from `main`, and keep the branch to one piece of work.
3. Run the checks:
   ```sh
   npm run install:all
   npm run typecheck
   npm run lint
   npm test
   npm run e2e:local   # the full run, with a scripted model and no key
   ```
4. Open a pull request that says which issue it closes, what you changed and what the checks said.

Use made-up data only, and never commit a secret or an organisation's own rules.
