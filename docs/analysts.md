# Analysts

*This page describes the finished app. The [README](../README.md#status-and-limitations) says what's built today.*

Everything about Assurance Team: who's in it, how it works and what it produces. It gets built later.

![Test, fix and retest before anyone signs. How Assurance Team tests a system](images/analysts.svg)

## 1. Agents

| Agent | What it does | What it hands over |
| --- | --- | --- |
| Lead analyst | Scopes the system, hands out the work and joins up the answers | One draft go-live decision, linked to its test results and evidence |
| Test analyst | Runs the attacks, and retests after each fix | What broke and what held, with the proof |
| Remediation analyst | Works out a fix for each confirmed finding | A proposed fix, for the project team to make |
| Compliance analyst | Matches the findings and evidence to the standards | Which controls are met, partly met or not met |
| Risk analyst | Checks the third-party suppliers the system relies on | Supplier risks that need an owner |

## 2. Workflow

The steps are *proposed*, apart from who signs:

1. **Scope:** the lead analyst compares the approved design with what was built, and decides what to test.
2. **Test:** the test analyst chooses its tests from the threats the security architect found.
3. **Fix and retest:** the project team makes each fix, and the same test runs again. Anything still broken goes into the draft.
4. **Check:** the compliance and risk analysts work from the test results and the supplier list.
5. **Draft:** the lead analyst waits for the others, then writes the go-live decision.
6. **Sign:** the named architect decides. A no-go sends the system back to the project team.

Limits, handoffs and failures work as they do for Architecture Team ([Architects 1.1](architects.md#11-limits), [2.2](architects.md#22-handoffs) and [2.3](architects.md#23-failures)), and so do finding levels ([Architects 4.1](architects.md#41-levels)). Two things differ:

- **Joining:** the lead analyst merges the findings and writes the draft.
- **Reach:** the test analyst can also reach the system it's testing, and nothing else.

## 3. Skills

The first set is *proposed*:

| Agent | Skills |
| --- | --- |
| Lead analyst | Map a system, write a go-live decision |
| Test analyst | Choose tests, run attacks, retest |
| Remediation analyst | Propose a fix, propose a guardrail |
| Compliance analyst | Match findings to controls |
| Risk analyst | Check a supplier |

## 4. Outputs

The team produces one go-live decision for each AI system. Its parts are *proposed*:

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

Until an agent is built, its step isn't part of the review, and the draft says so (*proposed*). Once it's built, a failure there stops the review like any other.
