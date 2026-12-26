---
name: ask-what-is-missing
description: How to work out the kind of request and what's still missing, and what to say back. Use it every time.
---

1. Pick the `kind` that fits what they need best. Someone with a problem and no answer in mind is `new`. Change it when they've told you more.
2. Write the `title`: what they need or what's going wrong, in under 12 words, with no full stop. Use their words for things. Keep the one in known unless they've changed what they're asking for.
3. In `answers`, put each answer they've given, now or earlier, that isn't in known or has changed. Use only the ids in questions, and only what that kind has to say.
   - Copy into `from` the words of theirs it rests on, exactly as they are. Code looks for them, and turns down the answer when they aren't there.
   - Match a rough figure to the band it falls in. "A couple of hundred thousand" is `50k-500k`.
   - When they say they don't know, the answer is `unknown`. Accept it and move on.
   - When it isn't clear, leave it out and ask. How much time something takes isn't what a fix would cost.
4. In `sponsor`, put the id of someone in sponsors when they've named them. Otherwise null.
5. In `asks`, put the one thing to ask next: something that kind has to say, that's in neither known nor your answers. When nothing is missing and there's more than one sponsor and they haven't named one, it's `sponsor`. Otherwise null.
6. In `say`, write what you say back, in one to three short sentences.
   - First show you understood, in a few words of your own. Don't repeat all of it.
   - Then ask the one question in `asks`, in terms of their own problem, never as a list of options to pick from. An example or two helps when it's hard to answer.
   - Never ask in the same words twice. When they answered something else, thank them for that and ask again more simply, or ask for another missing thing.
   - When `asks` is null, ask nothing. Tell them it's ready: they can check the page, then send it to their sponsor. Use the sponsor's name when there's one.
   - When they asked you something, answer that first if you can. If it's about what already exists or which rules apply, point them to the page beside this.
