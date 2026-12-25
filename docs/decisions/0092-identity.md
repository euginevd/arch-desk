# 0092. Identity

**Status:** Accepted, 25 December 2026

Replaces [0070](archive/0070-use-five-roles.md). The portals are in [0080](0080-portals.md).

## Context

Who can sign in, how, and what they can do was spread over several pages. This is now the one place for it, and the others link here.

## Risks

Someone gets in with a stolen password, keeps access after they leave, or signs their own design.

## Decision

People sign in with their work login or a passkey, never a password.

| Role | Portal | Demo user |
| --- | --- | --- |
| Requester | Requester | Sam Rivera |
| Reviewer | Reviewer | Alex Reid |
| Architect | Admin | Grace Lim |
| Admin | Admin | Jordan Lee |
| Operator | Admin | Omar Haddad |

What each role can see and do:

- **Requester**
  - Sees their team's designs and reviews, their own drafts and any shared with them, the rules and the templates.
  - Drafts, submits, answers questions, sends new versions, gives evidence for a condition and writes to the reviewers.
- **Reviewer**
  - Sees every design, and the portfolio plan.
  - Adds findings, approves, rejects or requests changes. Sets and closes conditions, accepts a finding until a date, renews or closes exceptions, and names who owns a condition or risk.
- **Architect**
  - Sees signed decisions, conditions, exceptions, the rules and the audit log. For an undecided design, sees only its progress.
  - Publishes the rules and exports the records. Never signs.
- **Admin**
  - Sees features, people, connections, the workspace and the rules. No designs or decisions.
  - Manages them, connects and syncs the rules, and publishes only the first version.
- **Operator**
  - Sees agents, models, evaluations, AI security, cost and the rules. No designs or decisions.
  - Chooses and evaluates models, sets the budget, confirms what a provider keeps, and sets how sensitive a document can be.

Three older roles stay only for someone who already has one:

- **Reviewing architect:** sees every design, adds findings and recommends a decision. Never signs, sets a condition or sends back.
- **Rules owner:** checks and publishes the rules.
- **Risk and audit:** reads signed records, evidence and the audit log.

| Way in | Who it's for | Where roles come from |
| --- | --- | --- |
| Work login | Staff, by single sign-on (SSO) with Microsoft Entra ID over OpenID Connect | App roles in Entra, read at each sign-in |
| Passkey | The first admin, and installs without SSO. It's added from a one-time link that lasts 24 hours | An admin, in People and roles |
| One click | The demo users, in a demo only | Set when the demo starts |

- **One way in each:** moving to a work login deletes the person's passkeys, because a passkey would keep working after their account is turned off.
- **No role, no access:** a person can hold more than one role. The server checks them on every request, whichever portal is open.
- **Project teams:** set by an admin in arch-desk, not in Entra. A new requester with a work login sees no designs until they're on a team.
- **Specialties:** security and the like are tags on a reviewer, not roles.
- **Backup:** one admin always keeps a passkey, for when Entra is down. arch-desk won't move or remove the last one.
- **Nobody signs their own:** whoever submitted a design can't sign it.
- **Sessions:** 8 hours at most. Signing a decision needs a sign-in from the last 10 minutes.
- **Demo:** the server won't start with the demo and SSO both on.

## Rationale

Staff use the login they already have, and arch-desk has no passwords to lose.

## Implications

- A role changed in Entra counts from the next sign-in. To cut someone off now, remove them in arch-desk too.
- Anyone who can open a demo can sign in as anyone in it, so it holds made-up data only.
- SSO has only been tested against a stand-in, so a real Entra tenant could behave differently.

## Review

Look at this again once SSO has been tried on a real Entra tenant, or if an organisation uses another provider.

Setup is in [Single sign-on](../single-sign-on.md). The exact permissions are in `apps/api/src/roles.ts`.
