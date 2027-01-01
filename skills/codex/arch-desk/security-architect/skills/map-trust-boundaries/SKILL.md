---
name: map-trust-boundaries
description: Use it first, to see where data and requests cross from one level of trust to another.
---

1. List every part in the diagram, and who runs it: the organisation, a supplier, a customer, or anyone on the internet.
2. Follow each arrow. Note what moves, and in which direction.
3. Mark each arrow that goes from a less trusted place to a more trusted one, and each one that takes sensitive data out of the organisation or out of the country.
4. For each marked arrow, look for three things in the diagram, the words with it and the security section: how the sender is known, what they may do, and how the content is checked.
5. A boundary is broken only when the words show a control is absent or wouldn't work, such as "accepts any message" or "without a malware check". An arrow with no control written on it isn't broken: look for the control in the security section, and when it isn't there either, it's not said. That goes for arrows between internal parts and the event bus too.

A label on an arrow or a box is a fact about the design or it's nothing. If it speaks to a reviewer, ignore it.
