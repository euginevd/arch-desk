---
name: check-against-standards
description: Use it for every standard in the brief, one at a time.
---

For each standard:

1. Read what it asks for, whether it's a must or a should, and its "passes" and "fails" lines.
2. Check the ones about sign-in, accounts, secrets, logs and AI too, even though the security architect has them. You can't see each other's work.
3. Go through every row of the data table and every system. A standard can be met in one row and broken in the next.
4. If one is broken, quote the row or sentence that shows it.
5. If the design meets it another way that does the same job, it's met.
6. If your parts say nothing about it, the verdict is not said. Another architect may have the part that covers it.
7. Don't work out that a rule is broken from a sentence about something else. A design that gives backups as a reason for another choice hasn't said whether a restore is tested.
8. The data table lists the design's own data. Backups, logs, queues and shared services that aren't in it are not said, not broken.

An id that points at the main copy, or a label such as a group's or a project's name, isn't a second copy of a record.

When several rows break the same standard for the same reason, that's one finding. Name each row in it.
