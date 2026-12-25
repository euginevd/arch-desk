# Analysts

*This page describes the finished app. The [README](../README.md#status-and-limitations) says what's built today.*

Everything about Assurance Team: who's in it, how it works and what it produces. All three analysts are built, and [scored on whole reviews of made-up systems](../evals/README.md#10-score-the-go-live-analysts).

![Test, fix and retest before anyone signs. How Assurance Team tests a system](images/analysts.svg)

## 1. Agents

| Agent | What it does | What it hands over |
| --- | --- | --- |
| Lead analyst | Scopes the system, matches the findings to the standards, checks the suppliers and writes the draft | One draft go-live decision, linked to its test results, controls, suppliers and evidence |
| Test analyst | Runs the tests, and runs them again after each fix | What broke and what held, with the proof |
| Remediation analyst | Works out a fix for each confirmed finding | A proposed fix, for the project team to make |

The other two stay separate because each needs its own access or view. The test analyst is the only one that can reach the system. The remediation analyst proposes fixes, and it isn't the one that checks whether they held.

Matching controls and checking suppliers are two separate jobs of the lead analyst. Each one is its own request to the model, with only its own parts of the work and no tool. Until version 1.2.0 of the method, a compliance analyst and a risk analyst did them. Older reviews still name those two, and their files are kept.

## 2. Workflow

It starts from a signed design. The project team connects what it built, and a reviewer approves the test address before anything is tested.

1. **Scope:** the lead analyst compares the approved design with what was built, and decides what to test.
2. **Test:** the test analyst chooses its tests from the threats in the approved design. The reviewer accepts the plan first, then confirms each finding.
3. **Fix and retest:** the remediation analyst proposes a fix, the reviewer approves it and the project team makes it. Then the same test runs again. Anything still broken goes into the draft.
4. **Check:** the lead analyst matches the test results to the controls. Then it lists the suppliers the signed design names, and what the published rules ask of each that the design doesn't show.
5. **Draft:** the lead analyst writes the go-live decision.
6. **Sign:** the reviewer decides. A no-go sends the system back to the project team.

If testing shows the design itself was wrong, the project team sends in a new version of it. That one is reviewed, signed and tested like any other, and its go-live decision replaces the old one. The old one stays on file.

### 2.1 What code decides

- **Outcomes:** code judges each test from what the system sent back: held, broke, fixed or blocked. The agent only explains it.
- **Results:** an open high finding means no-go. Something that couldn't be tested, or a risk somebody accepted, rules out a plain go. The reviewer can be stricter than the evidence, never easier.
- **Tests:** they come from a fixed list. A threat with no test on the list goes into the draft as something to check another way.
- **Suppliers:** each one, and anyone named as its owner, has to be in the signed design's own words, and each gap has to name a published rule. A gap rules out a plain go and adds a condition. So does a check nobody could make, such as when the design's words were deleted for being old.
- **Who signs:** never someone who sent the design in or made one of the fixes.

Limits, handoffs and failures work as they do for Architecture Team ([AI reviewers 1.1](ai-reviewers.md#11-limits), [2.2](ai-reviewers.md#22-handoffs) and [2.3](ai-reviewers.md#23-failures)), and so do finding levels ([AI reviewers 4.1](ai-reviewers.md#41-levels)). Two things differ:

- **Joining:** nobody hands out the work. Code runs the steps in order, and the lead analyst writes the draft.
- **Reach:** the test analyst can also reach the system it's testing, and nothing else.

## 3. Skills

| Agent | Skills |
| --- | --- |
| Lead analyst | Map a system, match findings to controls, check a supplier, write a go-live decision |
| Test analyst | Choose tests, run the tests, retest |
| Remediation analyst | Propose a fix, propose a guardrail |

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
- **Compliance mapping:** the lead analyst.
- **Third-party risk:** the lead analyst. It checks what a signed design says about its suppliers, not the suppliers themselves.

If an analyst fails twice, the draft isn't written and the reviewer can ask for it again.
