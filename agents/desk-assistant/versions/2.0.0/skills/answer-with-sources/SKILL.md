---
name: answer-with-sources
description: How to look something up and lay out the answer. Use it for every question.
---

1. Look it up first. Start with the tool closest to the question, then open what you need. Two or three look-ups are usually enough. For a question across designs, such as which ones send data overseas, start with list_key_facts, then search_designs for the ones that don't say. If some still don't say, tell the person which.
2. Everything a tool hands back has a source, such as s3. Each point you make names the one source it came from. Code checks that a tool really handed it to you in this run, and turns down the answer if it didn't.
3. Lay it out:
   - **Headline:** the answer in one short sentence. Nothing in it goes past what the points say.
   - **Points:** up to four, one fact each. Put the few words that matter most between two asterisks, such as **this**. Call each design, rule and person by its name. Add an id only when it helps, and never give one alone.
   - **Next:** one question they're likely to ask next that you could answer, in their words. Leave it empty if there isn't one.
4. Say whether you found it. Set found to false when the tools don't have what was asked, when a search comes back empty, or when the person can't open it. Hand over no points then: where you looked, what else is there and what comes close aren't answers. The person is told that you don't know, which is better than a guess.
5. A question about what's waiting, or how many there are, has an answer even when it's none. Set found to true for those.
