# Early architecture check

Someone in the business needs something, and wants to know early whether it's worth taking further. It could be something new, an upgrade, a tool to buy, a business service, a replacement or a system to retire. They say what the problem is in their own words, the desk asks for what's missing, and they get one page back:

- **Duplicates:** past requests like this one, who asked and how they went.
- **Reuse:** what the organisation already has that might do the job.
- **Rules:** which standards are likely to apply, and what could block it.
- **Path:** how big it is, how much design review it needs, and who approves it.

It carries the Initiate phase of the [journey](journey/README.md#1-initiate). A request goes in, and the gate is the sponsor backing it or not. No architect is involved until Design. On the Features page it's called Requests, and its id is `requests` ([Features](features.md)).

## Who does what

| Role | What they do |
| --- | --- |
| Requester | Raises requests, and sees only their own. It's all they see in arch-desk |
| Sponsor | Backs the ones sent to them, or doesn't. It's all they see too |
| Solution architect | Can raise requests too |
| Lead reviewer | Reads every request sent to a sponsor or closed, in one list, and decides none |

Nobody backs their own request.

## Steps

1. **Say what should change:** a requester's Home has one box, **What would you like to change?** It can be a problem to fix, a tool to buy, or a system to replace or retire. There's no type to pick and no form. A solution architect picks **Check a request** on Home.
2. **Talk it through:** before it asks anything, the desk looks at past requests, what the organisation already has and the rules, and says what it found. It works out what kind of request it is, gives it a short title, and asks for what's missing, one question at a time. For work that comes up again and again, it asks how often and how long each one takes. "I don't know" is an answer. They can change something by saying so, until it's sent.
3. **See the page:** the talk is on the left, with what the desk took from it underneath. The page is on the right and fills in as they answer. They can tell the desk when something on it is wrong. It's a draft until the sponsor decides.
4. **Choose:** use what's already there, which closes the request, join someone else's request for the same thing, or send it to a sponsor. If they named one in the talk, that's the one picked. The desk never sends it.
5. **Back it:** the sponsor gets an email with who's asking, what it's called and a link. The link opens one screen: the ask, what the problem costs beside the rough price, what's already there, what could stop it and what backing it means for them. Beside it the desk suggests an answer. Nothing is picked for them.
6. **Ask first:** the sponsor can ask a question before deciding, and whoever asked can answer. Both stay with the request, and an answer brings a new suggestion.
7. **Decide:** go ahead, use what we have, or not now, with a reason. It needs a recent sign-in, and it locks the page. Whoever asked, and anyone who joined, gets an email.
8. **Carry on:** a backed request is ready for a business case. arch-desk doesn't carry that phase yet, so it stops there.

| Kind | What it has to say |
| --- | --- |
| Something new, a business service or a replacement | The rough cost, the information it touches and who would rely on it |
| A system to retire | The rough cost of retiring it, the information it holds and who relies on it now |
| An upgrade | The rough cost, what's being changed and who would rely on it |
| A tool to buy | The rough cost, the information it touches and whether we already buy from the vendor |

**Tracking:** each row under **Your requests**, and each request's own page, shows where it is across the eight phases of the [journey](journey/README.md), from Initiate to Retire. It only tracks. Initiate is the one phase arch-desk carries for a request, so a backed one says the business case is next, and one that isn't going ahead says it closed in Initiate. The sponsor's list and the lead reviewer's show the same.

They can take a request back any time before it's decided. The sponsor gets an email, and can't open it any more.

**Joining** needs a request under Duplicates that's still with a sponsor, or was backed. Theirs closes, and they can read the one they joined, with its messages but without its author's talk with the desk. Its author gets an email, and the sponsor sees who else needs it.

The emails need a mail server ([Email](email.md)). Without one, everything still shows in arch-desk.

In the demo, Maeve is an AML analyst. Most of the team's time goes on gathering the evidence for each alert. Ruth, head of financial crime, is the sponsor.

## What the AI does

Two agents work on a request. Their folders are in `apps/api/agents`, and neither has been scored.

- **`request-helper`** does the talking. It reads what the person said, picks the kind, fills in the answers and picks which systems and rules bear on the problem.
- **`request-adviser`** suggests one of the three answers to the sponsor, with a reason and perhaps a question to ask first. Only the sponsor sees it, and what it suggested is kept with their answer.

What keeps them in line:

- **They have no tools.** Neither can open anything, send a request or answer one.
- **Code finds, the agent picks.** Code gives it up to 12 systems, designs and blueprints and 18 rules that share words with the request, and it can only pick from those. Whatever code would have shown and the agent left out is listed under the rules, so nothing goes without a trace.
- **It doesn't read other people's requests.** It's told who asked for something like this, when and how it went, and never what they wrote.
- **Every answer rests on the person's own words.** It has to copy the words each answer came from, and code turns down one they never said. A number or a name in the title has to be theirs too.
- **What they type goes through the [first gate](decisions/011-input-checks.md)** before the model reads it.
- **A suggestion uses only what's on the page.** Code turns down a number or a name that isn't there.
- **Only its author sees the talk.** The sponsor gets their first message, the title, the answers and the page.
- **It costs money to run.** Each reply is one short call, up to 60 an hour for each person and 30 for each request, and it counts towards the monthly budget as Talking through a request. A suggestion is one more call when it's sent, and one after each answer from whoever asked.

**With no model,** such as no key, a used-up budget or a demo on built-in answers, or when a reply fails, the person picks from the three questions instead. Code guesses the kind from their words, the page shows whatever matches on words, and the sponsor gets no suggestion. In a demo on built-in answers, `WRITING_HELP=true` turns the talk on.

## How the page is worked out

Code builds the page, from what the agent picked or from its own matches. Code in `apps/api/src/early-check.ts` compares the request's words with the systems list, the signed designs, the blueprints and the published rules. Each item says where it came from and which words it matched on.

- **Duplicates** shows up to three requests that were sent or closed, if they share at least two words and two in five of the shorter one's. It gives the name, date and outcome, and never what the person wrote, because people see only their own requests. It's looked up again when the request is sent.
- **Size** is large if it costs more than $500,000 or customers would rely on it. It's small if it costs less than $50,000 and no more than one team would rely on it. Anything else is medium, and so is a cost nobody knows yet.
- **Reuse and Rules** show the closest matches, four and six at most, each in a sentence or two. A request that says assistant, agent or AI also looks for rules about AI. The answers about people's details and customers bring in rules the same way. The kind of request doesn't change either.
- **What the problem costs** comes from how often it comes up and how long each one takes, in the person's own words. Code turns that into hours a year and full-time people, counting 250 working days and 1,700 hours a person. It shows dollars only when they said what an hour costs.
- **Path** asks for a full review if it uses AI, touches people's information, serves customers, costs more than $500,000, or nobody knows yet what data it touches. So does an upgrade that holds more information, moves somewhere else or isn't clear yet, and a tool from a new vendor or one nobody has picked. Anything else is a light one.
- **It finds by words, not meaning.** A system that does the job but describes it in other words won't show, because the agent never gets it.

The words and the page are sealed in the database. A decided page can't change.
