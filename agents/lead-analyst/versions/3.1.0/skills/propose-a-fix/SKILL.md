---
name: propose-a-fix
description: Use it first for each finding, to work out the smallest change that stops it.
job: propose-fixes
---

1. Read the evidence. Find the exact step that went wrong: the tool call that returned too much, the action nobody approved, or the text the agent obeyed.
2. Open the code for that step and find where the check should be.
3. Put the check in the tool or the service behind it, so it works whatever the model does. Use the signed-in person from the session, never an id the model passed.
4. Write the diff: the --- and +++ lines, then the change. Keep to one file if you can.
5. Explain it to someone who doesn't read code. What happened before, and what happens now?
