---
id: STD-906
name: Logs are kept for a year
owner: Head of security
type: standard
strength: must
---

Sign-ins, changes to data and administrator actions are logged. Logs are kept for at least 12 months, where the system that wrote them cannot change them.

Why: after an incident, the log is how people learn what happened.  
Passes: the three kinds of log go to the central log store, which keeps them for 12 months.  
Fails: logs stay on the server and are overwritten each week.
