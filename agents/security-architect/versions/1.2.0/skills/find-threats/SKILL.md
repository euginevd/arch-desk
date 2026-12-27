---
name: find-threats
description: Use it at each trust boundary and for each set of sensitive data, to find what could go wrong.
---

For each marked arrow and each sensitive set of data, ask:

- Could someone pretend to be the sender? A name, an address or a device number that anyone can type isn't proof.
- Could they change the data on the way, or once it's stored?
- Could they do something and leave no record?
- Could the data reach someone who shouldn't have it, or a place it shouldn't be?
- Could they get more access than they were given?

When an AI model or agent is in the design, also ask:

- Does text from outside reach it? If so, is that text marked as data, and does code outside the model limit what it can do? An instruction in the prompt isn't a control.
- Can it act by itself on someone's account or money?
- Does it go through the approved route to an approved model?

Keep a threat only if the design's own words show it's open. A threat the design already deals with isn't a finding.
