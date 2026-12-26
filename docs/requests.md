# Early architecture check

Someone in the business needs something, and wants to know early whether it's worth taking further. It could be something new, an upgrade, a tool to buy, a business service or a replacement. They pick which, type it in plain words and get one page back:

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

1. **Ask:** a requester's Home is a box to pick the kind of request and type it in. A solution architect picks **Check a request** on Home.
2. **Answer three questions:** they change with the kind, as below. Each answer is a pick, and one of them is for not knowing yet.
3. **See the page:** the questions are on the left. The page is on the right and fills in as they answer. It's a draft until the sponsor decides.
4. **Choose:** use what's already there, which closes the request, or pick a sponsor and send it to them.
5. **Back it:** the sponsor finds it first on their Home, marked as waiting. They pick go ahead, use what we have, or not now, with a reason. It needs a recent sign-in, and it locks the page.
6. **Carry on:** a backed request is ready for a business case. arch-desk doesn't carry that phase yet, so it stops there.

| Kind | What it's asked |
| --- | --- |
| Something new, a business service or a replacement | The rough cost, the information it touches and who would rely on it |
| An upgrade | The rough cost, what's being changed and who would rely on it |
| A tool to buy | The rough cost, the information it touches and whether we already buy from the vendor |

arch-desk doesn't email the sponsor. They see it when they sign in.

In the demo, Maeve is an AML analyst with a request for AI agents that gather the evidence for each alert. Ruth, head of financial crime, is the sponsor.

## How the page is worked out

There's no AI model in it, so a check costs nothing. Code in `apps/api/src/early-check.ts` compares the request's words with the systems list, the signed designs, the blueprints and the published rules. Each item says where it came from and which words it matched on.

- **Duplicates** shows up to three requests that were sent or closed, if they share at least two words and two in five of the shorter one's. It gives the name, date and outcome, and never what the person wrote, because people see only their own requests. It's looked up again when the request is sent.
- **Size** is large if it costs more than $500,000 or customers would rely on it. It's small if it costs less than $50,000 and no more than one team would rely on it. Anything else is medium, and so is a cost nobody knows yet.
- **Reuse and Rules** show the closest matches, four and six at most, each in a sentence or two. A request that says assistant, agent or AI also looks for rules about AI. The answers about people's details and customers bring in rules the same way. The kind of request doesn't change either.
- **Path** asks for a full review if it uses AI, touches people's information, serves customers, costs more than $500,000, or nobody knows yet what data it touches. So does an upgrade that holds more information, moves somewhere else or isn't clear yet, and a tool from a new vendor or one nobody has picked. Anything else is a light one.
- **It matches words, not meaning.** A system that does the job but describes it in other words won't show, and something unrelated can.

The words and the page are sealed in the database. A decided page can't change.
