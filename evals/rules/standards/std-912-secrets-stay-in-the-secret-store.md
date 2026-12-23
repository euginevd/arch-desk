---
id: STD-912
name: Secrets stay in the secret store
owner: Head of security
type: standard
strength: must
---

Passwords, keys and tokens are kept in the shared secret store, and read when a system starts. They are never kept in code, settings files or documents.

Why: a settings file is copied, shared and backed up, and the secret goes with it.  
Passes: the service reads its database password from the secret store each time it starts.  
Fails: the password is in a settings file in the code repository.
