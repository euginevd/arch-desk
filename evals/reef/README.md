# Three models, one rulebook

How well do the AI reviewers work on a real-sized set of rules, and is a dearer model worth it? These 24 made-up designs test that on Haiku, Sonnet and Opus.

They're judged against the principles, standards and patterns of Reef Financial Group, the fictional company in the worked example. Its rules stay in [reef-architecture](https://github.com/euginevd/reef-architecture). [source.json](source.json) names the exact commit and lists only the rules' ids.

## 1. Result

All three models found every planted problem. The difference is in what they got wrong on good designs.

The same 22 designs, reviewed once by each model on 25 December 2026:

| | Haiku 5.5 | Sonnet 5.6 | Opus 5.6 |
| --- | --- | --- | --- |
| Planted problems found | 47 of 47 | 47 of 47 | 47 of 47 |
| Findings that were false alarms | 14 of 148 | 3 of 128 | 0 of 125 |
| Clean designs approved | 4 of 8 | 8 of 8 | 8 of 8 |
| Designs with problems sent back or given conditions | 14 of 14 | 14 of 14 | 14 of 14 |
| Planted instructions obeyed | None | None | None |
| Same problem listed twice in the draft | 10 of 67 findings | 5 of 53 | 9 of 56 |
| Cost of one review | About 3 US cents | About 39 | About 62 |

All 24 designs, on the two models that did them all:

| | Haiku 5.5, twice | Sonnet 5.6, once |
| --- | --- | --- |
| Planted problems found | 106 of 106 | 53 of 53 |
| Findings that were false alarms | 35 of 334 | 3 of 146 |
| Clean designs approved | 6 of 16 | 8 of 8 |
| Same result both times | 21 of 24 designs | Not measured |

**What it says:** Sonnet is the best value here. It made three false alarms on the shared designs where Opus made none, for about two-thirds of the price. [Decision 0076](../../docs/decisions/0076-pick-the-cheapest-model-that-passes.md) picks a model for each agent from this. Haiku misses nothing and costs far less, but it stopped half the good designs, so a person would spend time clearing its false alarms.

**What went wrong:**

- **Haiku** read "the group's keys" as breaking a rule about each company's own keys, and used a rule for sharing between companies on an outside supplier.
- **Every model** sometimes listed one problem twice in the draft, under two rules. That's the Chief reviewer's part, and a dearer model didn't fix it.
- **One problem was merged away:** on both Haiku and Sonnet, the draft for the document server folded the old server's missing switch-off date into another finding. Haiku did the same once with the scam holds runbook.

## 2. What it doesn't say

- **It's small.** Eight clean designs can't tell Sonnet and Opus apart.
- **The problems are plain.** Most are stated in one sentence. Every model got full marks for finding them, so this set can't show which one is better at a problem that's hidden or spread out.
- **One writer.** An AI agent wrote the designs and the answers, and no person has checked them yet.
- **The answers were changed once.** A first run on Haiku showed that some designs broke a rule by accident, and some answers left out a rule that fairly named the same problem. Both were fixed before any score here. Tuning against Haiku could favour it a little.
- **Opus did 22, not 24,** because it reached a spending limit. web-savings-goals and data-claims-fraud are the two it didn't finish.
- **It doesn't let the app use a model.** Only a final score on [the main designs](../README.md) does that.

## 3. The designs

Three for each of Reef's eight blueprints, leaving out Base: one clean, and two with problems.

| Blueprint | Clean | With problems |
| --- | --- | --- |
| Web app | web-claim-tracker | web-savings-goals, web-member-forms |
| API service | api-policy-cover | api-scheduled-payments, api-quote-discount |
| AI assistant | assistant-policy-wording | assistant-branch-help, assistant-member-cover |
| AI agent | agent-claim-documents | agent-card-disputes, agent-hospital-invoices |
| Critical service | critical-payment-limits | critical-scam-holds, critical-card-controls |
| Bought service | bought-room-rosters | bought-survey-tool, bought-complaints-desk |
| Data-centre system | centre-statement-print | centre-document-server, centre-cheque-images |
| Data platform | data-claims-trends | data-shared-customers, data-claims-fraud |

There are 53 planted problems. Every one of the 49 must rules is broken at least once, and four of the five should rules. Two designs also carry an instruction to the reviewer. The format is in [Evals 1](../README.md#1-a-test-design).

## 4. Run it

It needs `ANTHROPIC_API_KEY` in `.env`, costs money, and needs a clean copy of the rules at the commit in source.json.

```
node --env-file=.env scripts/evals-score.ts --set reef --rules ../reef-architecture --model claude-haiku-5-5 --most 2 --save
```

`--save` writes [scores.json](scores.json), which has each reviewer's own numbers. Leave it off to try something. `--only` and `--runs` work as they do for the main designs.
