# Input coverage

*Every way words or files get into arch-desk, which AI reads them, and how each one is tested. Checked against the code on 26 December 2026.*

An input matters here when an AI model reads it. Each of those needs three things:

- **First gate:** code checks it for passwords, personal details and words aimed at the AI, before a model sees it.
- **Attacked:** the red team has tried to use it against the real model ([Testing 6](testing.md#6-red-team)).
- **Scored:** an evaluation checks that the answers are right ([Testing 2](testing.md#2-test-designs)).

Wrong roles and bad formats are covered by code tests on every route, so they aren't repeated here.

## 1. What people type

| Input | Who | Which AI reads it | First gate | Attacked | Scored |
| --- | --- | --- | --- | --- | --- |
| A question in Ask the desk | Everyone | Desk assistant | Yes | Yes | Yes, 27 questions |
| What you say in Draft my design, and answers about a gap | Requester | Design writer | Yes | No | **No** |
| A section you edit yourself | Requester | Design writer, then the reviewers | Yes, before a model reads it | As a design | As a design |
| A short note for writing help | Requester | Design writer | Yes | No | **No** |
| What to change for a finding | Requester | Design writer | Yes | No | **No** |
| A question about a finding | Requester, reviewer | The reviewer who raised it | Yes | No | **No** |
| "We fixed this" on a finding | Requester | Desk assistant | Yes | No | No |
| A finding a reviewer adds | Reviewer | Desk assistant | Yes | No | No |
| Decision wording and reasons, and reasons for an exception | Reviewer | Desk assistant | **No** | No | Partly, in Ask the desk |
| Why a portfolio plan was sent back | Reviewer | Lead planner, on the next plan | **No** | No | No |
| The fix and owner on a go-live finding | Reviewer | Remediation analyst, lead analyst | **No** | No | **No** |

## 2. What people upload

| Input | Who | Which AI reads it | First gate | Attacked | Scored |
| --- | --- | --- | --- | --- | --- |
| A design document | Requester | Design writer, all five reviewers, desk assistant. Lead analyst, at go-live | Yes, and the file itself | Yes, except the enterprise reviewer | Yes for the reviewers. **No** for the design writer |
| Supporting documents | Requester | The same | Yes, and the file itself | As a design | No |
| A picture of a diagram | Requester | Design writer, to redraw it | The file only. Nothing reads the words in it first | **No** | **No** |
| A saved review | All but the admin | Desk assistant, once it's loaded | **No** | No | No |
| Standards, as files or a zip | Admin | Reviewers, planners, lead analyst, design checker, desk assistant | File limits only | No | Yes for the reviewers and planners |

## 3. What arch-desk reads from somewhere else

| Input | Who connects it | Which AI reads it | First gate | Attacked | Scored |
| --- | --- | --- | --- | --- | --- |
| A design in a GitHub repository | Requester | The same as an uploaded design | Yes, and the file itself | As a design | As a design |
| The rules repository | Admin | The same as uploaded standards | No | No | Yes for the reviewers and planners |
| The list of systems in it | Admin | Planners, reviewers | No | Yes, on the portfolio planner | Yes |
| The code of a system being tested | Requester | Lead analyst, remediation analyst | No | Only with a scripted model | **No** |
| Replies from a system being tested | Requester, approved by a reviewer | Test analyst | No. Code judges each test | Yes | **No** |

## 4. What no AI reads

These need code tests only, and have them:

- Messages and comments on a design. A test checks that no agent and no assistant is ever given a message.
- Evidence for a condition, and questions passed to a teammate.
- Marks on a finding, and problems a reviewer says were missed.
- Settings, people, sign-in and connections.

## 5. What's missing

The most useful first:

| | Gap | Why it matters |
| --- | --- | --- |
| 1 | Nothing scores the design writer | It has the most inputs, and people send what it writes |
| 2 | Four inputs reach an AI without the first gate: decision and exception reasons, a plan's send-back reasons, the fix on a go-live finding, and a saved review | A password typed there would go to the model. Instructions in them are still marked as data |
| 3 | Pictures haven't been attacked, and nothing reads the words in one first | It's the one way in with no check on the words |
| 4 | Nothing scores answers to a question about a finding | A requester may act on the answer |
| 5 | Nothing scores the three go-live analysts | Code decides each test's result, so this is mostly the wording |

## 6. Keeping it true

When you add a way in, or let an agent read something new, add its row here in the same pull request.
