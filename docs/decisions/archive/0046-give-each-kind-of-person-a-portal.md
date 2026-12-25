# 0046. Give each kind of person a portal

**Status:** Superseded by [0080](../0080-portals.md), 25 December 2026. The Architect portal has been called the Reviewer portal since 24 December 2026

## Decision

It's still one web app. It has three portals: Requester, Architect and Admin. Each has its own sign-in page, first page and short menu ([Experience 2](../../experience.md#2-portals-and-menus)). Roles still decide what a person can do, and the server checks them.

## Rationale

One menu for everyone showed people work that wasn't theirs. Now each person sees only what they came to do.
