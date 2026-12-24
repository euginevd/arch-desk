# Requirements

What each requirement in [Architecture 8](architecture.md#8-requirements) measured, on 23 December 2026.

| ID | Requirement | Result |
| --- | --- | --- |
| NFR-01 | A draft is ready within 30 minutes of a complete design | **Met.** The slowest of 13 drafts took 2.0 minutes |
| NFR-02 | 10 reviews can run at once | **Met.** 10 of 10 ran at the same time, and all were drafted within a minute |
| NFR-03 | Designs, records and AI models stay in the country the organisation picks | **Partly met.** See [below](#location) |
| NFR-04 | Signed records are kept for seven years, or longer | **Met by design.** Nothing in the app deletes a signed record, and the database refuses to. Seven years can't be measured yet |
| NFR-05 | One ID follows a design from intake to signature | **Met.** A test follows one ID through intake, each agent, the draft and the signature |
| NFR-06 | The web app meets WCAG 2.2, level AA | **Met in every check a program can do.** A person still has to do [the rest](#access) |

## Speed and size

`scripts/send-designs.ts` sent 10 of the test designs to the app in Docker, all in the same second. The model was Claude Haiku 5.5, on the real API, and the engine was one container.

| What was sent | Rules | Drafts ready in | Cost |
| --- | --- | --- | --- |
| 10 test designs at once | The demo's made-up few | 0.6 to 0.9 minutes | US$0.11 |
| 3 Reef designs at once ([examples](../examples/README.md)) | Reef's 57 | 1.7 to 2.0 minutes | US$0.08 |

These are short designs. A longer one takes longer, and so does a slower model.

## Location

- **Designs and records: met.** They stay in the database, the files and the backups on the machine arch-desk runs on. Nothing else keeps a copy, so choosing the machine chooses the country.
- **AI model: not met for every country.** arch-desk calls Claude on Anthropic's own API. That can be held to the United States, or left to run anywhere, and offers [no other country](https://platform.claude.com/docs/en/manage-claude/data-residency). An organisation that needs its model in Australia needs a second provider, such as its own cloud's model service. That's [retired for now](https://github.com/euginevd/arch-desk/issues/121).

## Retention

- The database refuses any change to a signed record or its audit entries, and any delete.
- An organisation can set how long uploaded designs are kept. The signed record stays, with the words each finding quotes and a fingerprint of the design.
- Backups are kept for 30 days unless `BACKUP_KEEP_DAYS` says otherwise. To keep seven years of records through the loss of a machine, keep the newest backup somewhere else.

## Access

`node scripts/e2e/accessibility.ts` opens the three sign-in pages, then every page of each portal as the person who works there, and the few a rules owner and risk and audit see. It also opens an upload, a new draft, the signing panel, Ask the desk, search and the menu of portals. It runs axe-core's rules for WCAG 2.2 levels A and AA at a laptop's size and a phone's, goes through each page with the Tab key, and checks that nothing scrolls sideways at 320 pixels wide. The first run found an account button with no name on a phone, two parts of a page with the same name, and a panel marked as two things at once. All are fixed, and it finds nothing now.

A program finds only some problems. Before anyone claims the level, a person should:

- use it with a screen reader, from sign-in to a signature
- use it at 400% zoom
- read each label and error for sense
