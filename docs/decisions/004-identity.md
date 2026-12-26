# 004. Identity

**Status:** Accepted, 25 December 2026

## Context

A signed decision is only worth something if we know who signed it. This is the one place for who gets into arch-desk, how they prove who they are, and what they can do.

## Risks

- Someone signs in as somebody else, or still has access after they leave.
- One person gets enough access to approve their own work.
- The work login is down and nobody can get in.

## Decision

### 1. Sign-in

There are no passwords. Each person has one way in.

| Way in | Who it's for |
| --- | --- |
| Work login | All staff, by single sign-on (SSO) with Microsoft Entra ID |
| Passkey | The backup admin, and everyone in an install without SSO |

- **First admin:** someone with a shell on the server makes a one-time link.
- **Moving to a work login:** deletes the person's passkeys, because a passkey would keep working after their account is turned off.
- **Another provider:** one that follows OpenID Connect can take Entra's place, if it sends the roles.

### 2. Multi-factor

Everyone uses multi-factor authentication (MFA), of a kind a fake site can't steal.

- **Passkey:** this is already two factors in one step, the device and a fingerprint, face or PIN. arch-desk refuses one without the second part.
- **Work login:** Entra does the check, through a Conditional Access policy the organisation sets on arch-desk. It should ask for phishing-resistant MFA and a managed device, and block risky sign-ins.
- **arch-desk checks it too:** a work login with no proof of MFA in its token is refused.
- **Signing a decision:** needs a sign-in from the last 10 minutes.
- **Signing with a work login:** Entra has to show phishing-resistant MFA for that signature, through a Conditional Access authentication context.

### 3. Roles

- **Business requester** (Requester portal): raises a request before a project starts, and sends it to a sponsor. Sees only their own requests, and never a design ([Early architecture check](../requests.md)).
- **Executive sponsor** (Requester portal): does all a requester does. Also backs the requests sent to them, or doesn't, and signs each one's business case or writes it. Never sees a design.
- **Business analyst** (Requester portal): does all a requester does. Also writes the business case for a request its sponsor backed. It's for whoever writes one, whatever their job title. Never sees a design.
- **Project manager** (Requester portal): does all a requester does. Also gets a project ready once its money is approved, and records the team, the signed plan and the money being released. Never sees a design.
- **Solution architect** (Requester portal): can raise requests too, and sees their own team's designs. Submits them, answers questions and shows that conditions are met.
- **Delivery lead** (Requester portal): does all a requester does. Also picks up a signed design's build pack, shows that conditions are met and puts it live.
- **Reviewer** (Reviewer portal): sees every design. Adds findings, sets conditions, and approves, rejects or asks for changes. One who specialises in security also changes and signs threat models.
- **Lead Reviewer** (Reviewer portal): does all a reviewer does. Also publishes the rules, reads the audit log and exports the records.
- **Admin** (Admin portal): runs people, connections, AI models, budget and safety settings. Publishes only the first version of the rules, at setup. Sees no designs or decisions.

These always hold:

- Nobody signs their own design.
- Nobody backs their own request. A sponsor's goes to another sponsor.
- Only a request's sponsor signs its business case. They can sign one they wrote, because the review board and whoever approves the money still have to agree.
- Nobody changes their own roles.
- No role means no access. The server checks on every request.

### 4. Joining and leaving

- **Joining:** with a work login, roles come from Entra. With a passkey, an admin sets them and sends a one-time link that lasts 24 hours.
- **Teams:** an admin puts each solution architect on a project team. Until then they see no designs.
- **Leaving:** take their role away in Entra, then remove them in arch-desk, which cuts them off straight away. Removed only in arch-desk, they could sign back in. Changed only in Entra, it counts from their next sign-in, up to 8 hours later.
- **More devices:** people add a passkey for each one, after a fresh sign-in. They can't remove their last one.
- **Lost device:** an admin sends a new link. The old passkeys and any open sessions stop working.
- **Backup:** one admin always keeps a passkey, for when Entra is down. Each time it's used, an alarm goes to the security team.
- **Access review:** every quarter, managers check who has which role. Anyone not active for 90 days is marked for them.

### 5. Sessions and records

- **Sessions:** 8 hours at most, and signing out ends one on the server.
- **Limits:** sign-in attempts are limited.
- **Audit log:** holds each sign-in, refusal and role change. A passkey arch-desk doesn't know is only counted, because nobody can tell whose it is.
- **Alert:** the Admin portal shows one when failed sign-ins jump.
- **Break-in:** stop the web container and nobody can sign in. Changing the session key signs everyone out ([steps](../incidents/leak-or-break-in.md)).

### 6. Apps and AI agents

- **AI agents:** each has its own identity, with only the access it needs, so one can be traced or stopped without the rest. None can sign in as a person or sign a decision.
- **The assistant:** has only the access of the person using it, and does nothing until they confirm.
- **Other systems:** none can sign in. Monitoring can read figures only, with its own token.
- **GitHub:** read-only, with a short-lived token for one repo at a time.

## Rationale

Staff use a login they already have, so access follows the company's own joining and leaving process. Passkeys give small installs strong sign-in without Entra. Seven roles in three portals are quick to explain, and they keep the people who run the platform away from the decisions.

## Alternatives

- **Passwords, even with a texted code:** both can be stolen by a fake site.
- **Our own MFA on top of Entra:** staff would be asked twice, and Entra already does it.
- **More roles, with a separate architect and operator:** more to set up and test.
- **One reviewer role for everyone:** any reviewer could change the rules they're judged against.
- **Syncing people from Entra (SCIM):** more to run, and arch-desk already reads roles at each sign-in. Without it, someone who leaves can keep a session for up to 8 hours.

## Implications

- Conditional Access needs Entra ID P1, and blocking risky sign-ins needs P2.
- A Lead Reviewer can publish a rule and sign designs against it. Both are in the audit log.
- A real install needs at least two admins, so one person leaving doesn't lock everyone out.

## Review

Look at this again after the first install with SSO, or if an organisation uses another provider.

Setup is in [Single sign-on](../single-sign-on.md). The exact permissions are in `apps/api/src/roles.ts`.

## Demo users

These aren't part of the decision. A demo has one made-up person for each role, signed in with one click. Tess is a second sponsor, for the requests Ruth raises, and isn't on the sign-in page.

| Demo user | Role |
| --- | --- |
| Maeve | Business requester |
| Ruth | Executive sponsor |
| Bridget | Business analyst |
| Petra | Project manager |
| Sam | Solution architect |
| Alex | Security reviewer: a reviewer who specialises in security |
| Ravi | Delivery lead |
| Grace | Lead Reviewer |
| Jordan | Admin |

Anyone who opens a demo can sign in as anyone in it, so it holds made-up data only. The server won't start with the demo and SSO both on.
