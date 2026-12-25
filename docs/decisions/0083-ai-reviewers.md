# 0083. AI reviewers

**Status:** Accepted, 25 December 2026

Replaces [0006](archive/0006-keep-the-four-ai-reviewers-apart.md), [0009](archive/0009-limit-what-an-ai-reviewer-can-do.md), [0010](archive/0010-enforce-tools-and-limits-in-code.md), [0011](archive/0011-label-evidence-as-quoted-or-worked-out.md), [0012](archive/0012-pass-work-through-one-review-record.md), [0013](archive/0013-stop-a-review-when-an-agent-fails-twice.md), [0017](archive/0017-let-the-chief-reviewer-draft-the-record.md), [0018](archive/0018-keep-agents-in-versioned-markdown-files.md) and [0068](archive/0068-call-only-people-architects.md).

## Context

Five AI agents review a design before a person decides on it. We had to settle how they work together, and what stops one that gets it wrong.

## Risks

An agent's mistake, or a gap in a review, passes for a clean result and someone signs it.

## Decision

The Enterprise, Domain, Solution and Security reviewers check a design separately. The Chief reviewer joins up their findings and drafts the decision record.

- **Kept apart:** the four don't see each other's answers. All work passes through one shared review record, in a set format.
- **Limits:** an agent can't change a design, sign, accept a risk, go on the internet or talk to another agent directly. The engine enforces its tools and limits in code.
- **Evidence:** each finding says whether it's quoted from the design or worked out by the agent.
- **Failures:** an agent that fails tries once more, then the review stops. A review with a gap can't be signed.
- **Files:** each agent lives in versioned Markdown files.
- **Names:** "architect" only ever means a person. The AI ones are AI architecture reviewers.

## Rationale

- The first answer doesn't sway the rest.
- A rule in a prompt can be ignored, and one in code can't.
- The person signing knows which findings to check first.
- Code can check every step, and the trail is complete.
- Nobody mistakes an AI review for the decision of the architect who's accountable.

## Alternatives

- **A separate agent to write the record:** the Chief reviewer already joins up the answers, so it can write them up.

## Implications

- One failed agent holds up the whole review.
- An agent is upgraded like any other software, with a new version.
- Agent folders still end in `-architect`, such as `security-architect@1.2.0`, because signed records and scores point to those names.

## Review

Look at this again if reviews often stop because one agent failed, or a problem gets missed because the four couldn't compare notes.

The steps are in [AI reviewers 2](../ai-reviewers.md#2-workflow), and the files in [Architecture 3](../architecture.md#3-agent-files).
