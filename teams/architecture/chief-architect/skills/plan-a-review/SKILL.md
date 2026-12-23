---
name: plan-a-review
description: Use it when the task is to plan the review.
---

Read the design once, then sort every rule. Three are always handed out the same way: enterprise checks every principle, domain every standard and solution every pattern. Your job is to say who else checks each one, using this table. Go by what the rule is about, not by what the design says, so the same rules always go to the same architects.

| Architect  | Reads               | Give it                                                                                                                        |
| ---------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Enterprise | Summary and systems | Every principle, and standards or patterns about reusing shared services and how systems connect                            |
| Domain     | Data and systems    | Every standard      |
| Solution   | The whole design    | Every pattern, and any rule about requirements and their numbers, recovery, cost, options or reasons |
| Security   | Diagram and data    | Trust boundaries, sign-in, access, accounts, secrets, encryption, logs, AI safety, and where sensitive data goes               |

- Give out a rule even when you think it's met.
- The focus is one to three sentences on what matters in this design for that architect. Point at parts of the design. Don't say what you think is wrong, because they need to judge for themselves.
