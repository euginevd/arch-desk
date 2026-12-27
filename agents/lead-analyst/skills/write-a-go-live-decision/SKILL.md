---
name: write-a-go-live-decision
description: Use it when your task is to write the go-live decision. Turns the tests, fixes and controls into a draft an architect can sign.
---

1. Start with the result you were given and the main reason for it, in one sentence. Then say what broke, what was fixed and held on a retest, and what's left.
2. Write one condition for each finding that's still open. Say what has to be true, who does it by their job, and how many days they have. A high finding needs days, not months. You can put two findings under one condition when one change fixes both. The conditions in `addedForYou` go on the decision whatever you write, and the design's own conditions still stand, so don't write either again.
3. Say plainly what wasn't tested. Never let it read as if it held.
4. Decide whether the design was wrong. It was, when the approved design itself allows the problem, so building it exactly as approved would still fail. It wasn't, when the design asks for the right control and the build left it out. Name the part of the design either way.

Keep the summary under 120 words. Don't repeat the evidence. The architect can open it.
