---
name: sort-the-pieces
description: How to say where each numbered piece goes, or why it goes nowhere. Use it every time.
---

1. Go through the pieces in order. Neighbours that go to the same place make one entry: `first` and `last` are the numbers of the first and last piece in it. Every piece is in exactly one entry.
2. In `to`, name the section it belongs in. Use two or three only when a piece really tells each of them something, such as a table of systems that also says what data each one holds.
3. When a piece belongs in no section, leave `to` empty and say why in `why`:
   - `front-matter`: a contents page, a change history, a distribution list or a sign-off table.
   - `repeated`: another piece here says the same thing. The other one has to be kept.
   - `not-design`: nothing to do with the design, such as meeting notes, a project plan or a company's history.
   - `detail`: settings, code or lists far finer than a review needs.
   Set `why` to null whenever `to` has something in it. When you're not sure, put it in the closest section.
4. In `details`, give the business owner, the technical owner and the planned go-live when a piece names them: `value` copied exactly, and `piece`, its number. Use null for one that isn't there.
