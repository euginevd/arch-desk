---
id: PRI-901
name: Reuse what exists before building
owner: Head of architecture
type: principle
strength: should
---

Use a service the organisation already runs before buying or building another one.

The shared services are single sign-on, the gateway, the event bus, the notification service, the customer record, the key service, the secret store, the log store and the model gateway.

Why: each new system costs money to run, secure and retire.  
For a project: check the list of shared services first, and write down what you found.  
Passes: the design names the services it looked at, and gives a reason for each one it did not use.  
Fails: the design builds its own notification service and does not mention the shared one.
