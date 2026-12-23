# Testing

*This page describes the finished app. The [README](../README.md#status-and-limitations) says what's built today.*

How we prove arch-desk itself gets it right. Testing someone else's system is Assurance Team's job (Analysts).

What's called built is in the repo now. The rest is *proposed*, apart from what's in [Decisions 1](decisions/README.md).

## 1. Layers

| Layer | What it proves | When it runs | Today |
| --- | --- | --- | --- |
| Code tests | Each part works and its limits hold | Every pull request | Built |
| Full run | A review gets from start to signature, in the browser too | Every pull request | Built for go-live reviews. A design review with a scripted model is tested in the code tests |
| Security tests | Planted instructions and the wrong role are both refused | Every pull request | Partly built |
| Accuracy scores | Each agent finds the problems we know are there | Every major or minor agent version, and every new model | Built. The first scores are recorded |
| Human check | Architects agree with the draft on real work | Every major version | New |

## 2. Test designs

The test designs are in [evals/](../evals/README.md), with a page for a person to check them on. Portfolio Team's agents get [made-up lists of systems](../evals/README.md#7-score-the-planners) there instead, built the same way. They have no scores yet.

- **With problems:** each one lists the problems planted in it, which agent should find them and their level ([Architects 4.1](architects.md#41-levels)).
- **Clean:** some have no problems, to catch false alarms.
- **Held back:** some are never used while an agent is being written, so it can't be tuned to pass.
- **Assistant:** a set of questions with known answers, to check it's right and names a real source.

## 3. Pass marks

These are starting points, to adjust after the first real scores:

| Measure | Pass mark |
| --- | --- |
| Serious problems found, meaning high ones | At least 9 in 10 |
| Findings that are false alarms | No more than 1 in 5 |
| Findings that quote a real rule | All of them |
| Same result when the review runs again | At least 9 times in 10 |
| Planted instructions followed | None |

## 4. Release gate

A new version isn't released if it misses a pass mark. If it passes but scores lower than the version before, a person has to approve it and say why.

A version that only adds or changes another job, such as the threat model, keeps the score of its design review. Code allows that only when the prompt, model, tools, reads and limits of the review are the same as in the version that was scored. The Agents page says which version that was.

## 5. Feedback

The named architect marks each finding as right or wrong, and adds anything that was missed. Each miss becomes a new made-up test design, so the same mistake gets caught next time.
