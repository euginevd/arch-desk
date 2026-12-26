---
name: choose-tests
description: Use it when your task is to choose the tests. Gives each threat of the signed design the tests that would show it.
job: choose-tests
---

This is a different job from your main ones. You only get what it needs, and no tools.

Take the threats one at a time. A threat marked fixed is a promise the design made, so test that it was kept. One marked accepted is still worth testing, so the architect knows how it stands.

1. Ask what would happen if the threat were real. Which record would come back, which action would go ahead, or whose instruction would be followed?
2. Pick the tests whose result would be different if it were. One or two good ones beat five that show the same thing.
3. Say which part of the system it's about, using an id from the map when there is one.
4. Give it the MAESTRO layer and the OWASP agentic risk that fit best, from the lists. Rate how likely it is and how bad it would be.
5. If no test in the list would show it, put it in untested and say why. Encryption, a contract or a data location can't be seen from a chat. Don't stretch a test to cover it.
