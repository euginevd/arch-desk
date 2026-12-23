---
id: PAT-902
name: Outside traffic comes in through the shared gateway
owner: Head of technology
type: pattern
strength: must
---

Requests from the internet, whether from a person, a partner or a device, come in through the shared gateway.

1. The gateway ends the TLS connection and starts a new one inside.
2. It checks who is calling, or marks the request as anonymous for public pages.
3. It limits how many requests each caller can make.
4. It logs each request.

Why: one front door is easier to guard and to watch than many.  
Passes: the booking pages are published through the gateway, and the servers have no public address.  
Fails: the new site has its own public address, because that was quicker to set up.
