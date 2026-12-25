# Single sign-on

People can sign in to arch-desk with their work login, beside passkeys. It's built for Microsoft Entra ID, on standard OpenID Connect.

> **Tested against a stand-in, not a real tenant.** The tests run a small server that follows Microsoft's documents. Nobody has tried it with a real Entra tenant yet, so try it with one person first.

## Before you start

- **Set up the workspace.** Someone runs the enrol command on the server, and adds a passkey as the first admin. Keep that passkey: it's the way in when Entra isn't working.
- **Tell people who use a passkey.** They move to their work login the next time they sign in ([below](#people-who-already-have-a-passkey)).
- **Turn the demo off.** The server won't start with `DEMO` and single sign-on both on.
- **Know the web app's address.** It has to start with `https://`, or be `http://localhost` on your own machine. arch-desk uses the first address in `WEB_ORIGINS`.

## Set it up in Entra

In the [Microsoft Entra admin center](https://entra.microsoft.com), as at least a Cloud Application Administrator:

1. **Register the app.** Under App registrations, add one. Pick accounts in this organisational directory only (single tenant).
2. **Add the redirect address.** The platform is **Web**, and the address has to match exactly, capitals included:

   ```text
   https://<your web app>/api/work/sso/callback
   ```

   With Docker on your own machine, it's `http://localhost:5173/api/work/sso/callback`. Leave both implicit grant boxes empty.
3. **Add a secret or a certificate**, under Certificates & secrets. A certificate is safer. For a secret, copy its **Value**, not its ID.
4. **Add the app roles**, under App roles. The allowed member type is **Users/Groups**. The value has to match exactly:

   | Display name | Value |
   | --- | --- |
   | Requester | `project_team` |
   | Reviewer | `named_architect` |
   | Lead reviewer | `lead_reviewer` |
   | Admin | `administrator` |

   What each one can do is in [0092](decisions/0092-identity.md). Already have app roles from an older version? See [the older roles](#the-older-roles).

5. **Add the optional claims**, under Token configuration. The token type is **ID**:

   | Claim | Why |
   | --- | --- |
   | `auth_time` | **Needed to sign decisions**, and to change people. It says when the person last signed in |
   | `amr` | **Needed to sign in.** It says how the person signed in, so arch-desk can check they used multi-factor authentication. Entra leaves it out unless you add it |
   | `email` | Their email, for People. Without it, arch-desk shows their user name |

6. **Check the permissions.** arch-desk asks for `openid`, `profile` and `email`, all delegated. It needs nothing else, and never reads your directory.
7. **Give people roles.** Under Enterprise apps, open the app, then Users and groups. Pick a person or a group, and a role. A group needs Entra ID P1 or P2, and people in a group inside that group don't get the role.

8. **Require multi-factor authentication** for the app, with a Conditional Access policy. That needs Entra ID P1. arch-desk turns away anyone whose token doesn't show it.

Requiring assignment is optional. arch-desk turns away anyone with no role either way.

### Ask for a stronger sign-in to sign

This is optional, and needs Entra ID P1. Before someone with a work login signs a decision, Entra asks for a method a fake site can't steal: a passkey or security key, Windows Hello for Business, or a certificate.

1. **Add an authentication context.** Under Conditional Access, Authentication context, add one and tick **Publish to apps**. Note its ID, from `c1` to `c99`.
2. **Add a policy for it.** The target is that authentication context, not the app. Under Grant, pick **Require authentication strength**, then **Phishing-resistant MFA strength**.
3. **Register the methods first.** Someone who has none can't sign until they do.
4. **Put the ID in `SSO_SIGN_CONTEXT`.**

> **Do step 2 before step 4, and check it.** Entra can say a context is met when no policy uses it, and arch-desk can't tell the difference.

### The older roles

arch-desk used to have five more roles. They're gone, and their values in Entra do nothing now. **Someone with only an older value can't sign in** until you change it there:

| Older value | What it gave | Closest now |
| --- | --- | --- |
| `chief_architect` | Governance, and nothing to sign | `lead_reviewer`, which can also review and sign |
| `operator` | AI operations | `administrator`, which can also manage people and the platform |
| `reviewer` | Comments and recommends, and can't sign | `named_architect`, which can also sign |
| `rules_owner` | The rules and where they come from | `lead_reviewer` for the rules, or `administrator` for the connection |
| `risk_audit` | Reads signed decisions and the audit log | `lead_reviewer`, which can also review, sign and publish rules |

Each of these gives someone more than they had, so arch-desk never picks one for you. Change the assignments **before you upgrade**, because the upgrade stops while anyone still has an older role ([Releases](releases.md#from-a-version-with-the-older-roles)). `lead_reviewer` only works after the upgrade. Until then, give a future lead reviewer both `named_architect` and `chief_architect`, then change it to `lead_reviewer` straight after. Disable the older values in Entra once nobody has one, then delete them.

**`administrator` now includes AI operations.** Everyone who has it gets that at the upgrade, so check who does first.

## Set it up in arch-desk

Put these in `.env`, then restart the server:

| Name | Where it comes from |
| --- | --- |
| `SSO_TENANT_ID` | Directory (tenant) ID, on the app's Overview page |
| `SSO_CLIENT_ID` | Application (client) ID, on the same page |
| `SSO_CLIENT_SECRET` | The secret's value. Leave it empty if you use a certificate |
| `SSO_CLIENT_CERT` | The certificate, as PEM on one line with `\n` for breaks |
| `SSO_CLIENT_KEY` | The certificate's private key, the same way |
| `SSO_ISSUER` | Leave it empty for Entra's worldwide service |
| `SSO_SIGN_CONTEXT` | The authentication context to sign with, such as `c1`. Leave it empty to only need a recent sign-in |

The server won't start with only some of them. It never logs the secret or the key, and never sends them to the web app.

**Another provider:** leave `SSO_TENANT_ID` empty, and give its issuer address in `SSO_ISSUER`. It has to sign ID tokens with RS256, and send the role values above as a list in a `roles` claim. Its `amr` claim has to be a list with `mfa` in it. For an Entra national cloud, set both.

## How it behaves

The rules for signing in are in [0092](decisions/0092-identity.md). With single sign-on:

- **Roles come from Entra.** Someone with a work login gets exactly the roles in their token. To cut them off now, take their role away in Entra, then remove them in Settings.
- **No role, no access.** They're told to ask for one, and nobody is added.
- **Multi-factor every time.** The token has to show it (`mfa` in `amr`), or the sign-in is refused and nobody is added. Passkeys already need a fingerprint, face or PIN.
- **People shows it.** Each person's line says when their roles come from their work login. Those roles can't be changed there.
- **Project teams are set in arch-desk.** Someone new with the project team role starts on no team, and sees no designs. An admin adds them to one.
- **Only the backup admin has a passkey.** Anyone else's would keep working after their account is turned off. One admin always keeps one, for when Entra is down, and arch-desk refuses to move or remove them.
- **Every backup sign-in opens an alert,** for an admin to check it was needed ([Monitoring](monitoring.md)).
- **To hand the backup on,** add the next person as an admin and send them the link. If they already use a work login, remove them first. Once they add a passkey they're the backup, and the last one moves to their work login. Whoever got theirs most recently is the backup, and People says who it is.
- **Signing asks again.** Entra asks for the fresh sign-in in a new window, and arch-desk checks the time in the new token. Without `auth_time`, nobody with a work login can sign.
- **With `SSO_SIGN_CONTEXT` set, signing asks for more.** The new token has to name that context (`acrs`). This covers everything that asks for a recent sign-in, such as changing people, not only decisions. It lasts the same 10 minutes.

### People who already have a passkey

Turning single sign-on on deletes no passkeys and signs nobody out.

1. **That day:** whoever is signed in carries on until their session ends, 8 hours at most. If something asks them to sign in again first, they sign out and do step 2.
2. **Next time they sign in with their passkey:** it only proves who they are. arch-desk takes them to their work login, and they sign in there once.
3. **After that:** they use their work login. They keep their history and project teams, and their old passkeys are deleted.

Someone with no role in Entra can't finish step 2. They're told to ask for one, and their passkey still gets them back to the same step. So give everyone a role first (step 7).

People shows who hasn't moved yet, and who the backup admin is. If several admins have a passkey, the backup is whoever got theirs last, and the others move. If Entra isn't set up right, the backup admin can still get in. Emptying the `SSO_` settings and restarting lets everyone who hasn't moved use their passkey again.

### Someone who's already in arch-desk

arch-desk matches people by their tenant and object ID, never by email. An email can change, or go to someone else.

To move someone from a passkey before their next sign-in:

1. They open **Manage passkeys**, then **Move to your work login**. Or an admin sends them a one-time link from People.
2. They sign in with their work login from that link.

They keep their history and project teams, and their roles then come from Entra. To move them back, turn single sign-on off, remove them in People and add them again with the same email.

## When it doesn't work

The sign-in page says what's wrong in plain words. The server's log has a line starting with `Single sign-on:`, with Entra's own code when there is one (`AADSTS` and a number). The audit log shows each sign-in that worked or was refused.

| What people see | What to check |
| --- | --- |
| Single sign-on isn't set up right | The secret has expired, the client ID is wrong, or the token has no email. The server's log says which |
| Entra says the redirect address doesn't match | Step 2, and the first address in `WEB_ORIGINS` |
| You don't have a role in arch-desk | Step 7, and the exact values in step 4 |
| It didn't show that you used multi-factor authentication | The `amr` claim in step 5, then the policy in step 8. The server's log says which |
| Signing needs a stronger sign-in | The person has a phishing-resistant method, and `SSO_SIGN_CONTEXT` is the ID of a published context |
| It didn't show that you signed in just now | The `auth_time` claim in step 5, and the server's clock |

## Test it

- `npx vitest run --project api apps/api/src/work-logins` runs the whole trip against the stand-in.
- `npm run build`, then `node scripts/e2e/single-sign-on.ts`, does it in a real browser.

## Sources

Microsoft's pages, checked on 23 December 2026:

- [OpenID Connect](https://learn.microsoft.com/en-us/entra/identity-platform/v2-protocols-oidc) and the [authorisation code flow](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow)
- [ID token claims](https://learn.microsoft.com/en-us/entra/identity-platform/id-token-claims-reference) and [optional claims](https://learn.microsoft.com/en-us/entra/identity-platform/optional-claims-reference)
- [Authentication contexts](https://learn.microsoft.com/en-us/entra/identity-platform/developer-guide-conditional-access-authentication-context), [setting one up](https://learn.microsoft.com/en-us/entra/identity/conditional-access/concept-conditional-access-cloud-apps) and [authentication strengths](https://learn.microsoft.com/en-us/entra/identity/authentication/concept-authentication-strengths), checked on 25 December 2026
- [App roles](https://learn.microsoft.com/en-us/entra/identity-platform/howto-add-app-roles-in-apps) and [assigning people and groups](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/assign-user-or-group-access-portal)
- [Redirect addresses](https://learn.microsoft.com/en-us/entra/identity-platform/reply-url), [certificates](https://learn.microsoft.com/en-us/entra/identity-platform/certificate-credentials) and [signing key changes](https://learn.microsoft.com/en-us/entra/identity-platform/signing-key-rollover)
