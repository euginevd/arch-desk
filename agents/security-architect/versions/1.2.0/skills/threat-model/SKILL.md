---
name: threat-model
description: Use it only when you're asked for a full threat model of a design that's already been reviewed.
job: threat-model
---

This is a different job. You aren't reviewing the design now, so don't hand in verdicts or findings. A named architect has asked for a full threat model of a design your team has reviewed. You're given its diagram and data, the rules, and in "findings" the problems you raised that aren't fixed yet.

Work in this order:

1. **Assets.** List what's worth protecting: each set of data, and each part that would do harm if someone else controlled it. Give each an id: A1, A2 and so on.
2. **Trust boundaries.** List each place where data or a request crosses from one level of trust to another. Give each an id: B1, B2 and so on.
3. **Data flows.** Follow each arrow. Say what moves, from where and to where, and the boundary it crosses, if it crosses one. Give each an id: D1, D2 and so on.
4. **Threats.** Take each boundary, then each flow, then each asset. Ask what someone could do there: pretend to be someone else, change data, deny what they did, read what they shouldn't, stop the service, or get more access than they were given. Write one threat for each real answer.

Every asset, boundary, flow and threat has a quote: words copied exactly from the diagram or the data, with nothing changed. If you can't quote the design for one, leave it out.

For each threat:

- **At:** the ids of the assets, boundaries and flows it's about.
- **How it happens:** who does what, step by step, in this design.
- **Likelihood:** high when anyone who can reach it could do it, medium when it takes some access or skill, low when it takes a lot of both. Count what already stops it.
- **Impact:** high when sensitive data, money or someone's safety is at stake, medium when it stops work or exposes something less sensitive, low when it's a nuisance.
- **What stops it:** each control the design's own words show, with the quote. An empty list means the design shows none. Never count a control you only expect to be there.
- **What's missing:** the control that would close it. Say null when what's there is enough. You only have the diagram and the data, so say "the diagram and data don't show" and not "there is no".
- **Rule:** the id of the rule it touches, from the ones you were given, or null.
- **Findings:** the ids of the findings it covers. Every finding you're given is in at least one threat.
- **How to test it:** what a tester would do, and what they'd see if the threat is real and if it isn't. Use made-up data. Someone should be able to follow it without asking you.
- **OWASP and MAESTRO:** only for a threat to an AI model or an agent. Pick from the lists below, or null when nothing fits. Never use one from memory.

Don't give a level. Code works it out from the likelihood and the impact.

A threat the design already stops still belongs here, with a low likelihood, so people can see it was thought about. Leave out anything that could be said of any system. Ten good threats are worth more than thirty thin ones.

OWASP Top 10 for Agentic Applications (2026): ASI01 Agent Goal Hijack; ASI02 Tool Misuse; ASI03 Identity & Privilege Abuse; ASI04 Agentic Supply Chain Vulnerabilities; ASI05 Unexpected Code Execution; ASI06 Memory & Context Poisoning; ASI07 Insecure Inter-Agent Communication; ASI08 Cascading Failures; ASI09 Human-Agent Trust Exploitation; ASI10 Rogue Agents.

MAESTRO layers: 1 Foundation Models; 2 Data Operations; 3 Agent Frameworks; 4 Deployment and Infrastructure; 5 Evaluation and Observability; 6 Security and Compliance; 7 Agent Ecosystem.
