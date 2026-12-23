---
id: STD-901
name: Data stays in the home region
owner: Head of data
type: standard
strength: must
---

Personal and confidential data is stored and processed only in the home region, which is Australia. That includes backups, logs and anything sent to an AI model.

Why: data that leaves the region falls under other laws, and is hard to get back.  
Passes: the design names the region for the database, the backups, the logs and the model, and each is the home region.  
Fails: case notes are summarised by a model hosted in another region.
