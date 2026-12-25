# 0092. Identity

**Status:** Accepted, 25 December 2026

Replaces [0070](archive/0070-use-five-roles.md). The portals are in [0080](0080-portals.md).

## Context

A signed decision is only worth something if we know who signed it. This is the one place for who gets into arch-desk, how they prove who they are, and what they can do.

## Risks

- Someone signs in as somebody else, or still has access after they leave.
- One person gets enough access to approve their own work.
- The work login is down and nobody can get in.

## Decision

### 1. Sign-in

There are no passwords. Each person has one way in.

| Way in | Who it's for | Where it stands |
| --- | --- | --- |
| Passkey | Everyone today. Once the work login is on, only the backup admin | Built, and the main way in now |
| Work login | All staff, by single sign-on (SSO) with Microsoft Entra ID | Built, but off. Not tried on a real tenant |

- **First admin:** someone with a shell on the server makes a one-time link.
- **Moving to a work login:** deletes the person's passkeys, because a passkey would keep working after their account is turned off.
- **Another provider:** one that follows OpenID Connect can take Entra's place, if it sends the roles.

### 2. Multi-factor

Everyone uses multi-factor authentication (MFA), of a kind a fake site can't steal.

- **Passkey:** this is already two factors in one step, the device and a fingerprint, face or PIN. arch-desk refuses one without the second part.
- **Work login:** Entra does the check, through a Conditional Access policy the organisation sets on arch-desk. It should ask for phishing-resistant MFA and a managed device, and block risky sign-ins.
- **arch-desk checks it too:** a work login with no proof of MFA in its token is refused. *Not built yet.*
- **Signing a decision:** needs a sign-in from the last 10 minutes.
- **Signing with a work login:** Entra has to show phishing-resistant MFA for that signature, through a Conditional Access authentication context. *Not built yet.*

### 3. Roles

- **Requester** (Requester portal): sees their own team's designs. Submits them, answers questions and shows that conditions are met.
- **Reviewer** (Reviewer portal): sees every design. Adds findings, sets conditions, and approves, rejects or asks for changes.
- **Lead Reviewer** (Reviewer portal): does all a reviewer does. Also publishes the rules, reads the audit log and exports the records.
- **Admin** (Admin portal): runs people, connections, AI models, budget and safety settings. Publishes only the first version of the rules, at setup. Sees no designs or decisions.

These always hold:

- Nobody signs their own design.
- Nobody changes their own roles. *Not built yet.*
- No role means no access. The server checks on every request.

### 4. Joining and leaving

- **Joining:** with a work login, roles come from Entra. With a passkey, an admin sets them and sends a one-time link that lasts 24 hours.
- **Teams:** an admin puts each requester on a project team. Until then they see no designs.
- **Leaving:** take their role away in Entra, then remove them in arch-desk, which cuts them off straight away. Removed only in arch-desk, they could sign back in. Changed only in Entra, it counts from their next sign-in, up to 8 hours later.
- **More devices:** people add a passkey for each one, after a fresh sign-in. They can't remove their last one.
- **Lost device:** an admin sends a new link. The old passkeys and any open sessions stop working.
- **Backup:** one admin always keeps a passkey, for when Entra is down.
- **Unused access:** anyone not active for 90 days is marked for an admin to check.

### 5. Sessions and records

- **Sessions:** 8 hours at most, and signing out ends one on the server.
- **Limits:** sign-in attempts are limited.
- **Audit log:** holds each sign-in, refusal and role change. A passkey arch-desk doesn't know is only counted, because nobody can tell whose it is.
- **Alert:** the Admin portal shows one when failed sign-ins jump.
- **Break-in:** stop the web container and nobody can sign in. Changing the session key signs everyone out ([steps](../incidents/leak-or-break-in.md)).

### 6. Apps and AI agents

- **AI reviewers:** have no login and can never sign.
- **The assistant:** has only the access of the person using it, and does nothing until they confirm.
- **Other systems:** none can sign in. Monitoring can read figures only, with its own token.
- **GitHub:** read-only, with a short-lived token for one repo at a time.
- **Database:** arch-desk signs in to it as an ordinary user, never as its administrator.

## Rationale

Staff use a login they already have, so access follows the company's own joining and leaving process. Passkeys give small installs strong sign-in without Entra. Four roles are quick to explain, and they keep the people who run the platform away from the decisions.

## Alternatives

- **Passwords, even with a texted code:** both can be stolen by a fake site.
- **Our own MFA on top of Entra:** staff would be asked twice, and Entra already does it.
- **Five roles, with a separate architect and operator:** more to set up and test.
- **One reviewer role for everyone:** any reviewer could change the rules they're judged against.
- **Syncing people from Entra (SCIM):** more to run, and arch-desk already reads roles at each sign-in. Without it, someone who leaves can keep a session for up to 8 hours.

## Implications

- **The app still has the five roles.** Until it changes, the architect publishes the rules and reads the audit log in the Admin portal, and the operator runs the AI. The demo still has a fifth person, Omar Haddad, as the operator.
- Until arch-desk checks for MFA itself, an organisation that skips the Conditional Access policy can let a weaker sign-in through.
- Conditional Access needs Entra ID P1, and blocking risky sign-ins needs P2.
- A Lead Reviewer can publish a rule and sign designs against it. Both are in the audit log.
- A real install needs at least two admins, so one person leaving doesn't lock everyone out.

## Review

Look at this again once SSO has run on a real Entra tenant, or if an organisation uses another provider.

Setup is in [Single sign-on](../single-sign-on.md). The exact permissions are in `apps/api/src/roles.ts`.

## Demo users

These aren't part of the decision. A demo has one made-up person for each role, signed in with one click.

| Demo user | Role |
| --- | --- |
| Sam Rivera | Requester |
| Alex Reid | Reviewer |
| Grace Lim | Lead Reviewer |
| Jordan Lee | Admin |

Anyone who opens a demo can sign in as anyone in it, so it holds made-up data only. The server won't start with the demo and SSO both on.
