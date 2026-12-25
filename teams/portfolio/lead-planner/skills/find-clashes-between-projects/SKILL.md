---
name: find-clashes-between-projects
description: Use it when the task is to order the changes, once the steps are in order.
---

Look for steps that get in each other's way:

- Two steps change the same system at once.
- One step builds on a system that another step retires or replaces.
- A step has to be done by a date, but it waits for one with a later date or none.
- Several steps need the same owner before the same date.

Write each clash in a sentence or two: which steps, by title, and what has to be decided. If moving a step fixes it, move the step instead, and don't list it.
