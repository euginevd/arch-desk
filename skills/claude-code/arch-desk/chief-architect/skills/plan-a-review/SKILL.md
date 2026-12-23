---
name: plan-a-review
description: Use it when the task is to plan the review.
---

Read the design once, then sort every rule. Give each rule to the architect whose part of the design would show whether it's met. If two could each see it, give it to both.

| Architect  | Reads               | Give it                                                                                                                        |
| ---------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Enterprise | Summary and systems | Principles, reuse of shared services, patterns for how systems connect, and who makes the decisions                            |
| Domain     | Data and systems    | Who owns data, where it's kept, main copies, how long it's kept, and other business, application and technology standards      |
| Solution   | The whole design    | Requirements and their numbers, recovery, cost, options and reasons, patterns, and any rule only the later sections would show |
| Security   | Diagram and data    | Trust boundaries, sign-in, access, accounts, secrets, encryption, logs, AI safety, and where sensitive data goes               |

- Every rule goes to at least one architect, even when you think it's met.
- A rule about where sensitive data goes belongs to both security and domain.
- The focus is one to three sentences on what matters in this design for that architect. Point at parts of the design. Don't say what you think is wrong, because they need to judge for themselves.
