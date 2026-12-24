# Examples

## Files for a demo

The demo starts empty. Set it up as Reef Financial Group with these:

| File | Where it goes |
| --- | --- |
| [Reef logo](reef/reef-logo.png), also as [SVG](reef/reef-logo.svg) | The company step of the first-time setup |
| [AML alert triage agents](aml-agents/AML%20alert%20triage%20agents.docx), in Word | **Upload solution design** in the Requester portal |

The Word file has the same words as [design.md](aml-agents/design.md), with the diagram drawn. If you change one, change the other.

## Reef's designs and their reviews

Three designs from Reef Financial Group, a fictional Australian financial services group, reviewed as if they weren't built yet. The rules came from [reef-architecture](https://github.com/euginevd/reef-architecture), connected the way any organisation connects its own. None of them is copied here.

The reviews ran on 23 December 2026 with Claude Haiku 5.5. An agent's draft isn't a decision: each one waits for a named architect.

| Design | The agents' draft | Findings | Decision |
| --- | --- | --- | --- |
| [AML alert triage agents](aml-agents/design.md), for Reef Bank | Send back | 2 | Not made yet |
| [Travel claims agents](travel-claims/design.md), for UnderCover | Send back | 4 | Not made yet |
| Health cover and claims agents, for Health Assist | Send back | 6 | Not made yet |

The first two designs were put together from the documents in their own repos, and nothing was changed to get a better result. The third comes from a private repo, so its design and findings aren't here.

To run them yourself, start the demo with a model key, then:

```sh
node scripts/send-designs.ts --rules euginevd/reef-architecture \
  "AML alert triage agents=examples/aml-agents/design.md" \
  "Travel claims agents=examples/travel-claims/design.md"
```
