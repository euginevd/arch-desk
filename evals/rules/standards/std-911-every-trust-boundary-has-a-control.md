---
id: STD-911
name: Every trust boundary has a control
owner: Head of security
type: standard
strength: must
---

Where a request or a file moves from a less trusted place to a more trusted one, the design says three things: how the sender is known, what they are allowed to do, and how the content is checked. Files from outside are checked for malware before anyone opens them.

Why: most break-ins start at a boundary nobody was watching.  
Passes: partner files arrive over a signed-in connection, are checked for malware, and only then move to the internal store.  
Fails: an internal service trusts any message that reaches it.
