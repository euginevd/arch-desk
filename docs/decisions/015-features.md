# 015. Features

**Status:** Accepted, 25 December 2026

## Context

Not every organisation wants everything arch-desk can do. Switches spread over several pages are hard to find and easy to get wrong.

## Risks

Someone turns off a check that makes a signed record worth trusting, or a feature that's meant to be off still works.

## Decision

Every on and off switch is on one page in the Admin portal.

- **By phase:** features sit under the phase of delivery they belong to, and each phase has one switch over its features. Turning a phase off keeps each feature's own setting for when it's back on. A phase with nothing to switch doesn't show.
- **Roles first:** where a phase belongs to a role, the switch is named after the role. Turning it off takes the role's whole experience away, and its person in a demo. Two roles that can't work without each other share one switch.
- **Named in one word:** any other feature has a one-word name on the page, with one line under it on what it does.
- **Only where there's a reason:** a feature has a switch if it runs AI and costs money, sends something out, trusts work done outside arch-desk, is a whole team, or is a role with its own part of the portal. The rest are always on.
- **Off means gone:** a feature that's off leaves the menus and its pages, and the server refuses its routes. What it saved is kept, and shows again when it's back on.
- **One list in code:** it says what each feature is, its phase and which routes are its own. The page, the server and the tests all read it.
- **The settings file wins:** it can fix a feature on or off for the whole install, or take the page away.
- **Tested both ways:** a test turns each feature off in turn, and checks that its routes are refused and nothing else went.
- **Never a switch:** signing in, roles, the audit log, the checks on what's sent in, and a person signing every decision.

## Rationale

- With one page and one list, nobody has to hunt for a switch, and the page can't disagree with the server.
- What makes a record worth trusting can't be turned off, in the app or in the settings file.

## Implications

- A switch is for the whole organisation. A feature can't be turned on for some people first.
- Settings that aren't on or off, such as the company's name and the budget, stay on their own pages.

## Review

Look at this again if an organisation needs to try a feature with a few people first.

The list of features and the settings are in [Features](../features.md).
