---
name: find-what-already-exists
description: Use it for each new system or service the design adds.
---

1. List what's new: anything the design builds, buys or hosts for itself.
2. For each one, look in the rules for a shared service that does the same job.
3. If there is one, look for the design's reason for not using it. A reason that names what the shared one can't do is enough.
4. If there's no reason, that's a finding. Quote the words that show it's being built twice. A shared service the design doesn't mention isn't a finding by itself.
5. Check how it connects to other systems. A design that goes around a shared route, such as a gateway or an event bus, is a problem even when it reuses everything else.

6. Check data too. If the design keeps its own copy of something a shared service holds, and people can change it there, it's built twice.

Using a shared service the way it's meant to be used is never a finding. Calling one, such as sending a message, isn't an event that needs the event bus.
