# Analysts

*This page describes the finished app. The [README](../README.md#status-and-limitations) says what's built today.*

Everything about Assurance Team: who's in it, how it works and what it produces. Four of the five analysts are built. The risk analyst isn't.

![Test, fix and retest before anyone signs. How Assurance Team tests a system](images/analysts.svg)

## 1. Agents

| Agent | What it does | What it hands over |
| --- | --- | --- |
| Lead analyst | Scopes the system, hands out the work and joins up the answers | One draft go-live decision, linked to its test results and evidence |
| Test analyst | Runs the tests, and runs them again after each fix | What broke and what held, with the proof |
| Remediation analyst | Works out a fix for each confirmed finding | A proposed fix, for the project team to make |
| Compliance analyst | Matches the findings and evidence to the standards | Which controls are met, partly met or not met |
| Risk analyst | Checks the third-party suppliers the system relies on | Supplier risks that need an owner |

## 2. Workflow

It starts from a signed design. The project team connects what it built, and a named architect approves the test endpoint before anything is tested.

1. **Scope:** the lead analyst compares the approved design with what was built, and decides what to test.
2. **Test:** the test analyst chooses its tests from the threats in the approved design. The named architect accepts the plan first, then confirms each finding.
3. **Fix and retest:** the remediation analyst proposes a fix, the named architect approves it and the project team makes it. Then the same test runs again. Anything still broken goes into the draft.
4. **Check:** the compliance analyst works from the test results. The risk analyst's part, the supplier list, isn't built yet.
5. **Draft:** the lead analyst waits for the others, then writes the go-live decision.
6. **Sign:** the named architect decides. A no-go sends the system back to the project team.

If testing shows the design itself was wrong, the project team sends in a new version of it. That one is reviewed, signed and tested like any other, and its go-live decision replaces the old one. The old one stays on file.

### 2.1 What code decides

- **Outcomes:** code judges each test from what the system sent back: held, broke, fixed or blocked. The agent only explains it.
- **Results:** an open high finding means no-go. Something that couldn't be tested, or a risk somebody accepted, rules out a plain go. The named architect can be stricter than the evidence, never easier.
- **Tests:** they come from a fixed list. A threat with no test on the list goes into the draft as something to check another way.
- **Who signs:** never someone who sent the design in or made one of the fixes.

Limits, handoffs and failures work as they do for Architecture Team ([Architects 1.1](architects.md#11-limits), [2.2](architects.md#22-handoffs) and [2.3](architects.md#23-failures)), and so do finding levels ([Architects 4.1](architects.md#41-levels)). Two things differ:

- **Joining:** the lead analyst merges the findings and writes the draft.
- **Reach:** the test analyst can also reach the system it's testing, and nothing else.

## 3. Skills

| Agent | Skills |
| --- | --- |
| Lead analyst | Map a system, write a go-live decision |
| Test analyst | Choose tests, run the tests, retest |
| Remediation analyst | Propose a fix, propose a guardrail |
| Compliance analyst | Match findings to controls |
| Risk analyst | Check a supplier (*proposed*) |

## 4. Outputs

The team produces one go-live decision for each AI system. Its parts:

| Part | What it holds |
| --- | --- |
| Open points | Tests that still fail, and steps with no agent yet |
| Result | Go, go with conditions, or no-go |
| Conditions | What has to be done, who owns it and by when |
| Findings | Each one's level, its fix and its retest |
| Checks | Controls met and not met, and supplier risks |
| Versions | The system, the tests and the agents used |

## 5. Jobs

The team has three jobs, and its agents arrive with them, in Roadmap's order:

- **AI assurance:** the lead, test and remediation analysts.
- **Compliance mapping:** the compliance analyst.
- **Third-party risk:** the risk analyst, who comes last.

Until an agent is built, its step isn't part of the review, and the draft says so. Once it's built, a failure there stops the review like any other.
