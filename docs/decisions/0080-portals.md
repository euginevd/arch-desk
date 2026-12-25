# 0080. Portals

**Status:** Accepted, 25 December 2026

Replaces [0025](archive/0025-build-one-web-app.md), [0029](archive/0029-keep-the-menu-to-one-word-names.md), [0046](archive/0046-give-each-kind-of-person-a-portal.md) and [0071](archive/0071-split-admin-into-three-sections.md).

## Context

Three groups use arch-desk: project teams submit designs, reviewers decide on them and run the rules, and a third group runs the platform and the AI. Each group needs different pages. We needed to keep them apart without building and running three apps.

## Risks

A design or an approval condition waits, because the person it needs can't find it among pages meant for others.

## Decision

arch-desk is one web app with an All portals page and three portals. Each portal has its own address, sign-in page, first page and menu.

| Page | What it's for | Address |
| --- | --- | --- |
| **All portals** | Pick a portal | `/` |
| **Requester portal** | Submit designs and follow them | `/requester` |
| **Reviewer portal** | Review designs, decide and sign, and run the rules | `/reviewer` |
| **Admin portal** | Run the platform and the AI | `/admin` |

- **Containers:** all four pages run in web, with the server behind them. The AI reviews run in app, and the data is in db ([0090](0090-hosting.md)).
- **Access:** a role opens a portal, and [0092](0092-identity.md) says which.
- **Menus:** short names, one word where it's clear. A menu leaves out what a role can't open and what's switched off.
- **Sign-in:** one portal's sign-in page never opens another portal.
- **Setup:** only the Admin portal opens until it's finished.

## Rationale

The groups do different work on the same designs and records. A portal each keeps the work apart, and one app keeps the records in one place.

## Alternatives

- **One shared menu, with items hidden by role:** this was only ever a plan. One menu can't suit three groups that need different pages.

## Implications

- The rules are still in the Admin portal, until the app changes to match ([0092](0092-identity.md)).
- A new page needs a portal, a place on its menu and a role that opens it.
- Someone with two jobs changes portals to do both, from the menu at the top left.
- All three portals share web, so if web stops, they all stop.

## Review

Look at this again if a new type of user needs something none of the three portals covers.

What's on each menu, and how the pages work, is in [Experience 2](../experience.md#2-portals-and-menus).
