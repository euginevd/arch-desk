---
id: STD-910
name: One system holds the main copy
owner: Head of data
type: standard
strength: should
---

Each kind of record has one system that holds the main copy. Names, addresses and contact details of customers are held in the shared customer record.

Other systems keep the record's id and look the rest up when they need it. A copy kept for speed is read only, and is refreshed from the main one.

Why: two copies that can both be changed soon disagree.  
Passes: the booking system stores the customer's id, and reads the name from the customer record.  
Fails: a new system asks customers for their address again, and keeps its own version.
