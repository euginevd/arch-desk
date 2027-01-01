---
name: follow-the-request
description: Use it on every change.
---

Follow each request from the address to the record and back:

1. Who is asking, and does the code take that only from `request.user`?
2. For each record it reads or changes, is this person allowed? What if they type another record's id?
3. Is each value checked before it's used or stored? What if it's missing, huge, a number below zero or the wrong type?
4. Does every value go through `escape` on its way into a page?
5. What if two people do it at once?
6. Could an error, a page or a record give away something about another person?
7. Does the code do something the issue didn't ask for?
