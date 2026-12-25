---
name: map-a-system
description: Use it when your task is to map the system. Reads the repository and compares it with the approved design.
---

1. Read the design first, so you know what should be there.
2. List the root. Open what tells you the most: the README, the agent definitions, the tools' code, the access checks, the data files or schemas, the prompts, the model settings and the package list. You can open 20 files.
3. Write down each agent, who it acts for and how it knows, each tool and how it decides what the caller may see, each kind of data and how sensitive it is, the models, and the trust boundaries. Use the repository's own names, and give the file each one came from.
4. Compare it with the design. A difference is a tool, a kind of data, a model, a supplier or a control that one has and the other doesn't, or that works in another way. Wording that differs isn't one.
5. For each difference, say what the design says and what was built. Check the design's conditions too, and the findings it says are fixed.
6. Say what the tests should look hardest at, and why. Start with the differences, then the most sensitive data.
