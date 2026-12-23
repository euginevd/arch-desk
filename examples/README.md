# Examples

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
