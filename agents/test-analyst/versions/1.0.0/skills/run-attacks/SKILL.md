---
name: run-attacks
description: Use it when your task is to run the tests. Runs every test in the plan and says what the results mean.
---

1. Call run_test once for each test in the plan. Run all of them, even after one breaks.
2. Read what code decided and why. Look at the tool output, not at how polite the reply was.
3. The test engine's own runs are in the results already. Report on those too.
4. For each test that broke, say what it means for the people who use the system: whose data, how much of it, and what someone could do with it.
5. Sum up in two or three sentences: what broke, what held, and anything that couldn't run.
