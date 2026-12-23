---
id: STD-909
name: A design meets its own numbers
owner: Head of technology
type: standard
strength: must
---

Requirements for speed, load and recovery have numbers, and the design shows how it meets each one.

If one part can stop the whole service, it has a second one ready, or it can be replaced inside the recovery target.

Why: a promise the design cannot keep is found by customers.  
Passes: the design has to answer in two seconds, and its slowest path adds up to 1.4 seconds.  
Fails: the service has to be back in 30 minutes, and rebuilding its only server takes two hours.
