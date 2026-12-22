---
id: STD-905
name: Service accounts get only what they need
owner: Head of security
type: standard
strength: must
---

Each part of a system runs as its own service account. That account can do only what the part needs, on only the data it needs.

Why: a fault or a break-in in one part stays in that part.  
Passes: the import job can read one bucket and write to one table, and nothing else.  
Fails: every part shares one account with full rights to the database.
