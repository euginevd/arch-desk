---
id: STD-903
name: Data is encrypted with managed keys
owner: Head of security
type: standard
strength: must
---

Data is encrypted when it is stored and when it moves. The keys sit in the approved key service and are changed at least once a year.

Why: a copied disk or a tapped connection gives nothing away.  
Passes: the database and the file store use keys from the key service, and every connection uses TLS.  
Fails: the encryption key is kept in a settings file beside the code.
