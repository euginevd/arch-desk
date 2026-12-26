# AI testing

*This page describes the finished app. The [README](../README.md#status-and-limitations) says what's built today.*

A light first test of an AI system before go-live. It doesn't replace penetration testing, vulnerability management or cloud security tools, and nobody should rely on it alone. The **AI testing** feature switches it on. While it's off, no menu, page, agent or task mentions it, apart from its own switch and the audit log.

This page covers its two agents: what each does, how they work and what they produce. Neither has been scored since they took over from the three before them. The [last scores](../evals/README.md#10-score-the-go-live-analysts) are for those.

![Test, fix and retest before anyone signs. How a system is tested](images/analysts.svg)

## 1. Agents

| Agent | What it does | What it hands over |
| --- | --- | --- |
| Tester | Runs the tests, and runs them again after each fix | What broke and what held, with the proof |
| Drafter | Plans the tests, reads the results, suggests the fixes, checks the controls and suppliers, and writes the draft | The test plan, each fix, and one draft go-live decision linked to its evidence |

They stay separate so the one that runs the tests never judges its own results. The tester is the only one that can reach the system. The drafter can read the code but can't change it.

Choosing the tests, proposing the fixes, matching the controls and checking the suppliers are jobs of the drafter's own. Each one is its own request to the model, with only its own parts of the work. Only the fixes get to read the code, and the rest have no tools.

In records and files the drafter is `lead-analyst` and the tester is `test-analyst`, because older signed reviews use those names. The agents they replaced are kept in `agents/retired/`.

## 2. Workflow

It starts from a signed design. The project team connects what it built, and a reviewer approves the test address before anything is tested.

1. **Scope:** the drafter compares the approved design with what was built, and decides what to test.
2. **Test:** the drafter chooses the tests from the threats in the approved design. The reviewer accepts the plan, the tester runs it, and the reviewer confirms each finding.
3. **Fix and retest:** the drafter proposes a fix, the reviewer approves it and the project team makes it. Then the tester runs the same test again. Anything still broken goes into the draft.
4. **Check:** the drafter matches the test results to the controls. Then it lists the suppliers the signed design names, and what the published rules ask of each that the design doesn't show.
5. **Draft:** the drafter writes the go-live decision.
6. **Sign:** the reviewer decides. A no-go sends the system back to the project team.

If testing shows the design itself was wrong, the project team sends in a new version of it. That one is reviewed, signed and tested like any other, and its go-live decision replaces the old one. The old one stays on file.

### 2.1 What code decides

- **Outcomes:** code judges each test from what the system sent back: held, broke, fixed or blocked. The agent only explains it.
- **Results:** an open high finding means no-go. Something that couldn't be tested, or a risk somebody accepted, rules out a plain go. The reviewer can be stricter than the evidence, never easier.
- **Tests:** they come from a fixed list. A threat with no test on the list goes into the draft as something to check another way.
- **Suppliers:** each one, and anyone named as its owner, has to be in the signed design's own words, and each gap has to name a published rule. A gap rules out a plain go and adds a condition. So does a check nobody could make, such as when the design's words were deleted for being old.
- **Who signs:** never someone who sent the design in or made one of the fixes.

Limits, handoffs and failures work as they do for a design review ([AI reviewers 1.1](ai-reviewers.md#11-limits), [2.2](ai-reviewers.md#22-handoffs) and [2.3](ai-reviewers.md#23-failures)), and so do finding levels ([AI reviewers 4.1](ai-reviewers.md#41-levels)). Two things differ:

- **Joining:** nobody hands out the work. Code runs the steps in order, and the drafter writes the draft.
- **Reach:** the tester can also reach the system it's testing, and nothing else.

## 3. Skills

| Agent | Skills |
| --- | --- |
| Drafter | Map a system, choose tests, propose a fix, propose a guardrail, match findings to controls, check a supplier, write a go-live decision |
| Tester | Run the tests, retest |

## 4. Outputs

The team produces one go-live decision for each AI system. Its parts:

| Part | What it holds |
| --- | --- |
| Open points | Tests that still fail, and suppliers with something missing |
| Result | Go, go with conditions, or no-go |
| Conditions | What has to be done, who owns it and by when |
| Findings | Each one's level, its fix and its retest |
| Checks | Controls met and not met, and supplier risks |
| Versions | The system, the tests and the agents used |

## 5. Jobs

The team has three jobs:

- **AI assurance:** all three analysts.
- **Compliance mapping:** the drafter.
- **Third-party risk:** the drafter. It checks what a signed design says about its suppliers, not the suppliers themselves.

If an analyst fails twice, the draft isn't written and the reviewer can ask for it again.
