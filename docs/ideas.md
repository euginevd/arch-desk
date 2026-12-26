# Early architecture check

Someone in the business has an idea, and wants to know early whether it's worth taking further. They type it in plain words and get one page back:

- **Reuse:** what the organisation already has that might do the job.
- **Rules:** which standards are likely to apply, and what could block it.
- **Path:** how much design review it needs, and who approves it.

It carries the Initiate phase of the [journey](journey/README.md#1-initiate). An idea goes in, a request comes out, and the gate is the sponsor backing it or not. No architect is involved until Design. On the Features page it's called Ideas, and its id is `ideas` ([Features](features.md)).

## Who does what

| Role | What they do |
| --- | --- |
| Business user | Checks their own ideas, and backs the ones sent to them as the sponsor. It's all they see in arch-desk |
| Requester | Checks ideas too |
| Lead reviewer | Reads every idea sent to a sponsor or closed, in one list, and decides none |

Nobody backs their own idea.

## Steps

1. **Ask:** a business user's Home is a box to type the idea in. A requester picks **Check an idea** on Home.
2. **Answer three questions:** the rough cost, the information it touches and who would rely on it. Each answer is a pick, and "I don't know yet" is one of them.
3. **See the page:** the questions are on the left. The page is on the right and fills in as they answer. It's a draft until the sponsor decides.
4. **Choose:** use what's already there, which closes the idea, or pick a sponsor and send it to them.
5. **Back it:** the sponsor finds it first on their Home, marked as waiting. They pick go ahead, use what we have, or not now, with a reason. It needs a recent sign-in, and it locks the page.
6. **Carry on:** a backed idea is ready for a business case. arch-desk doesn't carry that phase yet, so it stops there.

arch-desk doesn't email the sponsor. They see it when they sign in.

In the demo, Maeve is an AML analyst with an idea for AI agents that gather the evidence for each alert. Ruth, head of financial crime, is the sponsor.

## How the page is worked out

There's no AI model in it, so a check costs nothing. Code in `apps/api/src/early-check.ts` compares the idea's words with the systems list, the signed designs, the blueprints and the published rules. Each item says where it came from and which words it matched on.

- **Reuse and Rules** show the closest matches, four and six at most, each in a sentence or two. An idea that says assistant, agent or AI also looks for rules about AI. The answers about people's details and customers bring in rules the same way.
- **Path** asks for a full review if it uses AI, touches people's information, serves customers, costs more than $500,000, or nobody knows yet what data it touches. Anything else is a light one.
- **It matches words, not meaning.** A system that does the job but describes it in other words won't show, and something unrelated can.

The words and the page are sealed in the database. A decided page can't change.
