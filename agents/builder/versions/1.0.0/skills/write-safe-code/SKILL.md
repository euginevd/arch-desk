---
name: write-safe-code
description: Use it for every change, before you hand it over.
---

For each request your code answers, check:

1. **Who:** use `request.user.id` for who's asking. Never take it from the form or the address.
2. **May they:** check it in the code that reads or changes the record, every time. Hiding a button isn't a check.
3. **Is it sound:** check every value's type, length and range. A form's values are text, and any of them can be missing. Answer 400 with a plain message, and keep what the person typed.
4. **Is it there:** answer 404 when a record isn't.
5. **Two at once:** when only one person can have something, use `store.insert` with an id made from it, and act on what it returns. Reading first and writing after isn't enough.
6. **On the page:** put every value through `escape`, in text and in attributes. Use `encodeURIComponent` for a value in an address.
