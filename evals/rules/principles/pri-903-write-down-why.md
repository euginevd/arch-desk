---
id: PRI-903
name: Write down why
owner: Head of architecture
type: principle
strength: should
---

For each choice that would be hard to undo, the design names the options it looked at and gives the reason for the one it picked.

Why: the next team needs the reason, not only the result.  
For a project: list the options in a short table, with what each one costs you.  
Passes: the design compares two databases, and says it chose the managed one because nobody is on call at night.  
Fails: the design says a choice was made after a comparison, and leaves out what decided it.
