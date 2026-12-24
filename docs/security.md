# Security

*This page describes the finished app. The [README](../README.md#status-and-limitations) says what's built today.*

How arch-desk protects itself and the designs it holds. Finding threats in someone's design is the Security reviewer's job ([AI reviewers](ai-reviewers.md)).

What's called today's or built is in the repo now. The rest is *proposed*, apart from what's in [Decisions 1](decisions/README.md).

## 1. Assets

What has to be protected, most important first:

1. **Designs and the list of systems:** they show how an organisation's systems work, and where they're weak.
2. **Decisions:** nobody gets to fake or quietly change one.
3. **Systems under test:** a test must not harm them, or reach anything else.
4. **Secrets:** model keys, repo access and test sign-ins.

## 2. Access

Each role gets this:

| Role | Can see | Can do |
| --- | --- | --- |
| Requester | Its own designs and reviews, the rules and the templates. A draft is seen only by the person who started it and the teammates they share it with | Draft, submit, answer questions, send a new version, give the evidence for a condition on their own approved design, and write to the architects |
| Reviewing architect | Every design in the organisation, with its draft decision | Add a finding, recommend a decision, and write to the team. Never sign, set a condition or send back |
| Reviewer, the approver | Every design in the organisation, and its portfolio plan | Everything a reviewing architect can, and request changes, approve, reject, set conditions and confirm they're met, name who owns a condition or a risk, renew or close an exception, accept a finding until a set date, and write to the team |
| Rules owner | The rules, their history and the repo they come from | Change the rules in Git, then check and publish each version |
| Risk and audit | Signed records, evidence and the audit log | Read only |
| Architect, the chief architect | Governance in the Admin portal: signed decisions, their conditions and exceptions, the rules and the audit log. For a design without a decision, only its name, team, stage, how long it has waited and why it was sent back. Never the design, its findings or its draft | Check and publish each version of the rules, and export the records. Signing a decision, closing a condition and renewing an exception stay with a reviewer |
| Admin | Overview and Platform: products, people, connections and the workspace, and the rules to read. No designs and no signed decisions | Manage them, and connect and sync the rules. Publish only the first version, to finish setup |
| Operator | Overview and AI operations: agents, models, evaluations, security and cost, and the rules to read. No designs and no signed decisions | Choose and evaluate models, set the monthly budget, confirm what a provider keeps, and set how sensitive a document can be |

- The app offers five of these: Requester, Reviewer, Architect, Admin and Operator. One person can hold more than one. Reviewing architect, Rules owner and Risk and audit are kept only for someone who already has one.
- The web app has three portals, and a person's roles decide which ones open ([Experience 2](experience.md#2-portals-and-menus)). A portal only sets what the menu shows. The server checks the role on every request.
- Nobody signs a design they submitted. Signing also needs a fresh sign-in from the last 10 minutes, which is today's rule.

## 3. Threats

| Threat | What stops it | Today |
| --- | --- | --- |
| A design or a repo carries planted instructions | The first gate stops the ones it knows. The rest reaches the model marked as data, and code checks every answer has the right shape and points at something real | Built |
| An agent reaches something it shouldn't | The engine checks every tool call in code. The agent has no open internet, and calls only approved addresses | Built |
| The wrong person signs | Roles, passkeys and an audit entry for every sign-off | Built. Single sign-on is built as code, and not tried on a real tenant yet |
| The assistant does something the person didn't mean | It has only that person's access, and nothing is signed or sent until they confirm it | Built |
| The demo's sign-in is left on in a real install | The server won't start with it on, unless the whole install is set up as a demo with a database of its own | Built. Anyone who can open a demo can sign in as anyone, so put one online with no model key, or a small monthly budget |
| A design leaks through the AI model | The provider agrees not to keep designs or train on them | An operator has to confirm the terms before a real design goes to the model. The agreement itself is between the organisation and the provider |
| A secret leaks | Secrets are sealed when stored, and never put in a prompt or a log | Built |
| A design is uploaded with a password or someone's details in it | Code looks for them first, and the AI gets nothing until they're taken out or called a false alarm, which goes in the audit log | Built. It finds common shapes, not everything |
| A document goes to the AI that's marked too high for it | An operator sets the highest marking allowed. Anything above it is turned away and not saved | Built. A document with no marking goes through |
| An uploaded file does harm when it's opened | It's checked by what's in it, and refused if it could run or fetch something | Built. It isn't a virus scanner |
| A picture has a password or someone's details in it | Code can't look inside a picture. The AI sees one only when the person asks, after the page tells them to look first. The words Desk reads out of it are checked before they join the design | Built, and it relies on the person looking |
| A picture carries code or a hidden instruction | It's drawn again on the server in a thread with no keys, and only that copy is shown. The agent that reads it has no tools, and a person checks what it drew | Built. Not tried with a real model |
| Someone floods it with reviews | A limit for each person and for the whole app | Built |
| A release is tampered with | Container images are signed, and list what's inside them | Written, and it runs with the first publish |

## 4. Confidentiality

All three are built. [Start](start.md) and [Backups](backups.md) say how to look after the keys.

- **Encryption:** designs and records are encrypted when stored and when sent. In Self-hosted, the organisation can use its own key.
- **Search:** the server opens only the designs a person may see, searches them in memory and keeps nothing. There's no readable search copy ([0051](decisions/0051-search-designs-in-memory.md)).
- **Logs:** they hold IDs, never the text of a design.
- **Messages:** what an architect and a team write to each other is encrypted too, comments and the words they quote included, and never goes to a model. The audit log and the evidence pack say that a message was written, not what it said.
- **Deletion:** the organisation sets how long uploaded designs are kept. Messages go after the same time, counted from the day each was written, but never while their design is being reviewed. The signed record stays, with a fingerprint of the design.

## 5. Higher rules

When Reef uses arch-desk, the group's own rules apply to it too (reef-architecture, standards/), mainly the ones on identity, data and keys, AI agents and suppliers. Any other organisation applies its own.
