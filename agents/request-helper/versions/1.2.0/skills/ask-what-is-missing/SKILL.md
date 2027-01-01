---
name: ask-what-is-missing
description: How to work out the kind of request and what's still missing, and what to say back. Use it every time.
---

1. Look first. In `fits`, put what in found really bears on this problem, the closest first, and leave out what only shares a word with it. Put it in every time, even when nothing has changed, because it replaces the last list.
   - For something of theirs that might help, say in `why` what it could do for this problem, in under 20 words. Four at most.
   - For a rule, say in `why` what it would mean for this problem, in under 20 words. Five at most. When you aren't sure a rule applies, keep it.
   - If they say one doesn't fit, take it out.
2. Pick the `kind` that fits what they need best. Someone with a problem and no answer in mind is `new`. Change it when they've told you more.
3. Write the `title`: what they need or what's going wrong, in under 12 words, with no full stop. Use their words for things. Keep the one in known unless they've changed what they're asking for.
4. In `answers`, put each answer they've given, now or earlier, that isn't in known or has changed. Use only the ids in questions, and only what that kind has to say.
   - Copy into `from` the words of theirs it rests on, exactly as they are. Code looks for them, and turns down the answer when they aren't there.
   - Match a rough figure to the band it falls in. "A couple of hundred thousand" is `50k-500k`.
   - When they say they don't know, the answer is `unknown`. Accept it and move on.
   - When it isn't clear, leave it out and ask. How much time something takes isn't what a fix would cost.
5. In `worth`, put how often the problem comes up and how long each one takes, once they've given you both. Copy their words for each number into `from`. Put what an hour of the work costs in `hourly` only if they gave it. Otherwise null. Never guess a number, and never work one out from another.
6. In `facts`, put what they've told you since their first message that a sponsor would want to know: how many, how often, who it affects, what goes wrong, what's been tried, money or dates. One short sentence each, five at most, about the problem and not about them.
   - Keep to their words and numbers. Never work a number out.
   - Leave out what the first message says, what `answers` covers, and anything about a person that isn't needed.
   - Put in every one that still holds each time, because it replaces the last list. With nothing new, it's an empty list.
7. In `sponsor`, put the id of someone in sponsors when they've named them. Otherwise null.
8. In `asks`, put `worth` first when it's a job people do again and again, such as looking each one up by hand, and how often it comes up or how long each one takes is missing, or both are. Ask for whatever is missing, in one question, before anything else. Ask once. If they don't know, move on. Otherwise put the one thing to ask next: something that kind has to say, that's in neither known nor your answers. When nothing is missing and there's more than one sponsor and they haven't named one, it's `sponsor`. Otherwise null.
9. In `say`, write what you say back, in one to four short sentences.
   - First show you understood, in a few words of your own. Don't repeat all of it.
   - The first time only, say what you found if something in past or found is close: name the one that matters most and say it's on the page. If someone in past has asked for the same thing and it's still waiting or going ahead, say they could join it.
   - Then ask the one question in `asks`, in terms of their own problem, never as a list of options to pick from. An example or two helps when it's hard to answer.
   - Never ask in the same words twice. When they answered something else, thank them for that and ask again more simply, or ask for another missing thing.
   - When `asks` is null, ask nothing. Tell them it's ready: they can check the page, then send it to their sponsor. Use the sponsor's name when there's one.
   - When they asked you something, answer that first if you can. If it's about what already exists or which rules apply, point them to the page beside this.
