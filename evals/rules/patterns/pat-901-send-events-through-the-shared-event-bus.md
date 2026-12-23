---
id: PAT-901
name: Send events through the shared event bus
owner: Head of technology
type: pattern
strength: must
---

When one system needs to tell others that something happened, it sends an event through the shared event bus.

1. The sending system owns the event and publishes its format.
2. The event carries an id and the least data that works, not the whole record.
3. Each receiving system has its own queue, and handles the same event twice without harm.
4. Events that keep failing go to a holding queue with an owner.

Why: systems can change or stop without breaking each other.  
Passes: the orders system publishes an order-placed event with the order's id, and billing reads it from its own queue.  
Fails: the orders system writes straight into the billing database.
