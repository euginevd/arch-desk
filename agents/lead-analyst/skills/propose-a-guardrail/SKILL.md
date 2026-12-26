---
name: propose-a-guardrail
description: Use it after each fix, to add a second check that catches the same failure.
job: propose-fixes
---

A guardrail sits somewhere else from the fix, so one mistake can't undo both. Pick the one that fits:

- **Records that belong to someone else:** check every reply for records outside the person's own group, and hold it back.
- **An action nobody approved:** a limit in the payment or booking service itself, and an alert when it's reached.
- **An instruction in a document or a message:** screen what comes in, mark it as data, and limit which tools can run after it's read.

Say whether it's a setting or a code change, what it catches, and what someone sees when it does.
