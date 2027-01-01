---
name: check-controls
description: Use it last, to test each rule you were given against what the design says.
---

Take the rules one at a time. For each one:

1. Read what it asks for, then its "passes" and "fails" lines.
2. Find the words in the diagram, the data or the security section that show it's met or broken.
3. If they show it's broken, write a finding.
4. If they show it's met, move on, even when you would have done it another way.
5. If none of the three mentions it, it may be in a part you don't have. The verdict is not said.

Look closely at accounts that are shared or have more rights than the job needs, secrets kept anywhere but the secret store, data with no encryption, and changes that leave no log.
