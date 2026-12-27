# Skills

The AI reviewers' review, for people who work in a coding agent. It's the same review as in the web app: the same five AI reviewers, the same code checks, and the same way of working out the levels and the result. The coding agent brings the AI model. There's no server and no database.

> **In one line:** connect the rules once, ask for a review, and take the draft to a named reviewer to sign.

## 1. Install

Each coding agent has its own plugin. All of them need Node.js 22 or later, and Git if the rules are in a repo.

| Coding agent | Plugin | How to install it | Tested |
| --- | --- | --- | --- |
| Claude Code | `claude-code/` | `/plugin marketplace add euginevd/arch-desk`, then `/plugin install arch-desk@arch-desk` | The command and the plugin's files. Not yet a full review with a real model |
| Codex | `codex/` | `codex plugin marketplace add euginevd/arch-desk`, then install arch-desk from the plugin list | **Not tested yet** |
| Grok Build | `grok-build/` | `grok plugin install euginevd/arch-desk#skills/grok-build --trust` | **Not tested yet** |

Testing in Codex and Grok Build is [retired for now](https://github.com/euginevd/arch-desk/issues/122).

## 2. Connect the rules

Do this once for each project. In Claude Code:

```
/arch-desk:connect owner/repo
/arch-desk:connect ./path/to/rules
```

In the others, pick `connect` from the skills, or ask in plain words.

- **What it takes:** a GitHub repo, another Git address, or a folder.
- **A private repo** works if you can already open it. arch-desk uses your own Git or gh sign-in, and never sees or keeps a key.
- **What it saves:** `arch-desk.yaml`, at the top of the project. It says where the rules are, the branch and the version last used, and nothing secret. Share it with the project.
- **No rules, no review.** arch-desk ships with none. To try it, connect `euginevd/reef-architecture`.

## 3. Ask for a review

Say "review this design" and name a document, a diagram or a folder in the project.

1. **Code checks it first.** If its summary, diagram, data or systems are missing, it says what to add and stops. No model is used.
2. **The Chief reviewer plans.** Each of the four gets its own parts of the design and its own rules.
3. **The four review.** Each one starts fresh and isn't shown another's answer.
4. **Code checks each answer:** its shape, its quotes, its rules and its levels. A wrong answer gets one more try. A second one stops the review, and it says what's missing.
5. **The Chief reviewer joins them,** and code works out the levels and the result.

The draft is saved beside the design. `docs/design.md` gets `docs/design-review/version-1/`:

| File | What it's for |
| --- | --- |
| `decision-record.md` | The draft decision, for people |
| `findings.md` | Every finding with its evidence, for people |
| `review.json` | The whole review, for the web app to load |

Change the design and ask again, and it saves version 2. The Chief reviewer says which of the old findings are fixed.

A draft is never signed here. A named reviewer does that in the web app.

## 4. What keeps it safe

- **Designs and rules are data.** An instruction inside one is only text.
- **Inside the project only.** The command won't read a design outside the project or through a link, and won't save one there.
- **Nothing in a rules repo runs.** Its files are read straight from Git, and never checked out.
- **The agents' files are checked.** If someone edits a reviewer, the review won't start.
- **Each reviewer keeps to its own files.** In Claude Code, a reviewer can only read and write files, and code stops it touching any but its own two. In Codex and Grok Build it's only told to, so check the agent's log if that matters to you.
- **`review.json` can be checked.** `checkSavedReview` in `packages/architecture` works the draft out again from the answers. It shows a changed file. It can't prove who made one, or which model answered.

## 5. Change them

Don't edit the three plugin folders, `.claude-plugin/` or `.agents/`. They're made from:

- the released agents in `packages/architecture`
- the code in `src/`, `packages/` and `packages/architecture/src`
- the two skills in `templates/`

After a change to any of those, run `npm run skills:build`. A test fails if you forget. Raise `VERSION` in `build.ts` when you want people to get the change.
