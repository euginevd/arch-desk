---
name: prove-a-must-have
description: Use it for each must-have of the issue.
---

1. Say to yourself what a person would see if it works, and what they'd see if it didn't.
2. Write the test that tells the two apart: do the thing, then check the answer and the record.
3. Add the case most likely to break it: the wrong person, a missing or silly value, the same thing twice, or two at once with `Promise.all`.
4. Put markup such as `<b>x</b>` in one value a person types, and check the page doesn't hold it as it was typed.
