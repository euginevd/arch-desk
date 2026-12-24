# Single sign-on

People can sign in to arch-desk with their work login, beside passkeys. It's built for Microsoft Entra ID, on standard OpenID Connect.

> **Tested against a stand-in, not a real tenant.** The tests run a small server that follows Microsoft's documents. Nobody has tried it with a real Entra tenant yet, so try it with one person first.

## Before you start

- **Set up the workspace.** Someone runs the enrol command on the server, and adds a passkey as the first admin. Keep that passkey: it's the way in when Entra isn't working.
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
   | Reviewing architect | `reviewer` |
   | Reviewer | `named_architect` |
   | Rules owner | `rules_owner` |
   | Risk and audit | `risk_audit` |
   | Architect | `chief_architect` |
   | Admin | `administrator` |
   | Operator | `operator` |

   `administrator` used to cover Governance and AI operations too. Someone who should keep those needs `chief_architect` and `operator` as well, or they lose them the next time they sign in.

5. **Add the optional claims**, under Token configuration. The token type is **ID**:

   | Claim | Why |
   | --- | --- |
   | `auth_time` | **Needed to sign decisions**, and to change people. It says when the person last signed in |
   | `email` | Their email, for People. Without it, arch-desk shows their user name |

6. **Check the permissions.** arch-desk asks for `openid`, `profile` and `email`, all delegated. It needs nothing else, and never reads your directory.
7. **Give people roles.** Under Enterprise apps, open the app, then Users and groups. Pick a person or a group, and a role. A group needs Entra ID P1 or P2, and people in a group inside that group don't get the role.

Requiring assignment is optional. arch-desk turns away anyone with no role either way.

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

The server won't start with only some of them. It never logs the secret or the key, and never sends them to the web app.

**Another provider:** leave `SSO_TENANT_ID` empty, and give its issuer address in `SSO_ISSUER`. It has to sign ID tokens with RS256, and send the role values above as a list in a `roles` claim. For an Entra national cloud, set both.

## How it behaves

- **Roles come from Entra.** Someone with a work login gets exactly the roles in their token. A change counts from their next sign-in, and a session lasts 8 hours at most. To cut someone off now, take their role away in Entra, then remove them in Settings.
- **No role, no access.** They're told to ask for one, and nobody is added.
- **People shows it.** Each person's line says when their roles come from their work login. Those roles can't be changed there.
- **Project teams are set in arch-desk.** Someone new with the project team role starts on no team, and sees no designs. An admin adds them to one.
- **One way in each.** Someone with a work login has no passkey, because a passkey would keep working after their account is turned off.
- **One admin always keeps a passkey.** arch-desk refuses to move or remove the last one.
- **Signing asks again.** It needs a sign-in from the last 10 minutes. Entra asks for it in a new window, and arch-desk checks the time in the new token. Without `auth_time`, nobody with a work login can sign.

### Someone who's already in arch-desk

arch-desk matches people by their tenant and object ID, never by email. An email can change, or go to someone else.

To move someone from a passkey:

1. They open **Manage passkeys**, then **Move to your work login**. Or an admin sends them a one-time link from People.
2. They sign in with their work login from that link.

They keep their history and project teams, and their roles then come from Entra. To move them back, remove them in People and add them again with the same email.

## When it doesn't work

The sign-in page says what's wrong in plain words. The server's log has a line starting with `Single sign-on:`, with Entra's own code when there is one (`AADSTS` and a number). The audit log shows each sign-in that worked or was refused.

| What people see | What to check |
| --- | --- |
| Single sign-on isn't set up right | The secret has expired, the client ID is wrong, or the token has no email. The server's log says which |
| Entra says the redirect address doesn't match | Step 2, and the first address in `WEB_ORIGINS` |
| You don't have a role in arch-desk | Step 7, and the exact values in step 4 |
| It didn't show that you signed in just now | The `auth_time` claim in step 5, and the server's clock |

## Test it

- `npx vitest run --project api apps/api/src/work-logins` runs the whole trip against the stand-in.
- `npm run build`, then `node scripts/e2e/single-sign-on.ts`, does it in a real browser.

## Sources

Microsoft's pages, checked on 23 December 2026:

- [OpenID Connect](https://learn.microsoft.com/en-us/entra/identity-platform/v2-protocols-oidc) and the [authorisation code flow](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow)
- [ID token claims](https://learn.microsoft.com/en-us/entra/identity-platform/id-token-claims-reference) and [optional claims](https://learn.microsoft.com/en-us/entra/identity-platform/optional-claims-reference)
- [App roles](https://learn.microsoft.com/en-us/entra/identity-platform/howto-add-app-roles-in-apps) and [assigning people and groups](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/assign-user-or-group-access-portal)
- [Redirect addresses](https://learn.microsoft.com/en-us/entra/identity-platform/reply-url), [certificates](https://learn.microsoft.com/en-us/entra/identity-platform/certificate-credentials) and [signing key changes](https://learn.microsoft.com/en-us/entra/identity-platform/signing-key-rollover)
