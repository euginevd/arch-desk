# Early architecture check

Someone in the business needs something, and wants to know early whether it's worth taking further. It could be something new, an upgrade, a tool to buy, a business service or a replacement. They say what the problem is in their own words, the desk asks for what's missing, and they get one page back:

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

1. **Say what the problem is:** a requester's Home has one box, **What's the problem?** There's no type to pick and no form. A solution architect picks **Check a request** on Home.
2. **Talk it through:** the desk works out what kind of request it is, gives it a short title, and asks for what's missing, one question at a time. "I don't know" is an answer. They can change something by saying so, until it's sent.
3. **See the page:** the talk is on the left, with what the desk took from it underneath. The page is on the right and fills in as they answer. It's a draft until the sponsor decides.
4. **Choose:** use what's already there, which closes the request, or send it to a sponsor. If they named one in the talk, that's the one picked. The desk never sends it.
5. **Back it:** the sponsor finds it first on their Home, marked as waiting. They pick go ahead, use what we have, or not now, with a reason. It needs a recent sign-in, and it locks the page.
6. **Carry on:** a backed request is ready for a business case. arch-desk doesn't carry that phase yet, so it stops there.

| Kind | What it has to say |
| --- | --- |
| Something new, a business service or a replacement | The rough cost, the information it touches and who would rely on it |
| An upgrade | The rough cost, what's being changed and who would rely on it |
| A tool to buy | The rough cost, the information it touches and whether we already buy from the vendor |

arch-desk doesn't email the sponsor. They see it when they sign in.

In the demo, Maeve is an AML analyst. Most of the team's time goes on gathering the evidence for each alert. Ruth, head of financial crime, is the sponsor.

## What the AI does

One agent, the request helper, does the talking. It reads what the person said, picks the kind and fills in the answers. Its folder is `apps/api/agents/request-helper`, and it hasn't been scored.

- **It has no tools.** It can't open anything, send the request or change the page. It's told nothing about what the page found.
- **Every answer rests on the person's own words.** It has to copy the words each answer came from, and code turns down one they never said. A number or a name in the title has to be theirs too.
- **What they type goes through the [first gate](decisions/011-input-checks.md)** before the model reads it.
- **Only its author sees the talk.** The sponsor gets their first message, the title, the answers and the page.
- **It costs money to run.** Each reply is one short call, up to 60 an hour for each person and 30 for each request, and it counts towards the monthly budget as Talking through a request.

**With no model,** such as no key, a used-up budget or a demo on built-in answers, or when a reply fails, the person picks from the three questions instead. Code guesses the kind from their words. In a demo on built-in answers, `WRITING_HELP=true` turns the talk on.

## How the page is worked out

No AI model works out the page. Code in `apps/api/src/early-check.ts` compares the request's words with the systems list, the signed designs, the blueprints and the published rules. Each item says where it came from and which words it matched on.

- **Duplicates** shows up to three requests that were sent or closed, if they share at least two words and two in five of the shorter one's. It gives the name, date and outcome, and never what the person wrote, because people see only their own requests. It's looked up again when the request is sent.
- **Size** is large if it costs more than $500,000 or customers would rely on it. It's small if it costs less than $50,000 and no more than one team would rely on it. Anything else is medium, and so is a cost nobody knows yet.
- **Reuse and Rules** show the closest matches, four and six at most, each in a sentence or two. A request that says assistant, agent or AI also looks for rules about AI. The answers about people's details and customers bring in rules the same way. The kind of request doesn't change either.
- **Path** asks for a full review if it uses AI, touches people's information, serves customers, costs more than $500,000, or nobody knows yet what data it touches. So does an upgrade that holds more information, moves somewhere else or isn't clear yet, and a tool from a new vendor or one nobody has picked. Anything else is a light one.
- **It matches words, not meaning.** A system that does the job but describes it in other words won't show, and something unrelated can.

The words and the page are sealed in the database. A decided page can't change.
