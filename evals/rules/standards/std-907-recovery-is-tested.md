---
id: STD-907
name: Recovery is tested
owner: Head of technology
type: standard
strength: should
---

Each system says how fast it has to be back and how much data it can lose. A restore from backup is tested against both at least once a year.

Why: a backup nobody has restored is only a hope.  
Passes: the design sets four hours to recover and one hour of data loss, with a yearly restore test and an owner for it.  
Fails: the design says backups run each night, and says nothing about restoring one.
