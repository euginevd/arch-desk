# 0078. Switch every feature in one place

**Status:** proposed, 25 December 2026

Extends [0003](0003-switch-teams-on-by-organisation.md), which gave each team a switch.

## Decision

Every on and off switch is on one page: Platform, Features. It replaces the Products and Demo pages, and the switch that was on Workspace.

- **Off means gone.** A feature that's off leaves the menus and its pages, and the server refuses its routes. What it saved is kept, and shows again when it's back on.
- **One list in code** says what each feature is, what it needs and which routes are its own. The page, the server and the tests all read it.
- **The settings file wins.** `FEATURES_ON` and `FEATURES_OFF` fix a feature for the whole install, and the page shows it as locked. `FEATURES_PAGE=false` takes the page away, so features only change in the file.
- **Every feature is tested both ways.** One test turns each one off in turn, and checks its routes are refused and nothing else went. Another checks it leaves its page.

## Not on the page

Signing in, roles, the audit log, the checks on what's sent in, and a person signing every decision. Those are what makes a record worth trusting, so nobody can switch them off, in the app or the settings file.

Settings that aren't on or off stay where they are: the company's name, roles, the AI model and the budget.

## What it can't do

A switch is for the whole organisation. There's no way to turn a feature on for some people first, and roles already decide who can do what.
