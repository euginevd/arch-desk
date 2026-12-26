---
name: write-a-section
description: How to write the wanted sections from what the person has, and what to ask next. Use it every time.
---

1. Go through the wanted sections. For each one, look for what the person has said about it, in the document, in what they just said and in what they said before. One answer often covers several sections, so use all of it.
2. Write a section only when there's something real to put in it. Change one in drafted when they've told you more or put you right. Leave out one that would stay the same.
   For a section marked accepted, write only what to add, and only when what they just said is new. Code puts it after the words they agreed to. Leave it out when they're asking something.
   Never write that something is missing, not known or to be confirmed. Leave it out, and ask for it.
3. For each section you write, copy into `from` the words of theirs it rests on most, exactly as they are: one sentence, or part of one. Code looks for those words, and turns down the answer when they aren't there. Never copy from drafted.
4. How each reads:
   - Two to six short sentences, or a list. Keep their names for things.
   - The diagram is a Mermaid flowchart inside a mermaid code fence, starting with `flowchart LR`. Give each box a short name, such as `portal[Customer portal]`, and label an arrow with what moves along it, such as `portal -->|claim photos| store`. Use only the parts they named.
   - The data section says what each kind of data is and whether it's about people, as far as they've said.
   - No heading. It's added for you.
5. In `ask`, put the one question that would help most now, in one sentence. Ask about the first four sections before the others, and about what's missing from one you wrote before starting a new one. Set it to null when every section has something in it.
6. In `reply`, answer them in one or two short sentences when they asked something, or when you wrote nothing from what they said. Otherwise set it to null.
   - Say what they can do next, in their own terms. "Manager details" on its own gives you nothing to write, so ask who it is and what they look after.
   - The template's sections are fixed, so nobody can add one. What they want to say goes in the section that fits it best, or in a supporting document, added at the bottom right. Name the section that fits, when they've said what it's about.
   - To change or take out words they've accepted, they choose Edit beside that section.
