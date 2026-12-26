# Early architecture check

Someone in the business has an idea, and wants to know early whether it's worth taking further. They type it in plain words and get one page back:

- **Reuse:** what the organisation already has that might do the job.
- **Rules:** which standards are likely to apply, and what could block it.
- **Path:** how much design review it needs, and who approves it.

It's a draft until an architect signs it. It's the first feature in the Initiate phase, and its id is `early-check` ([Features](features.md)).

## Who does what

| Role | What they do |
| --- | --- |
| Business user | Checks their own ideas. It's all they see in arch-desk |
| Requester | Checks ideas too. Also sees every idea with the go-ahead, and starts a design from one |
| Reviewer and lead reviewer | See every idea that has left its author, and sign the ones sent to them |

Nobody signs their own idea.

## Steps

1. **Ask:** a business user's Home is a box to type the idea in. A requester picks **Check an idea** on Home.
2. **Answer three questions:** the rough cost, the information it touches and who would rely on it. Each answer is a pick, and "I don't know yet" is one of them.
3. **See the page:** the questions are on the left. The page is on the right and fills in as they answer.
4. **Choose:** use what's already there, which closes the idea, or send it to an architect.
5. **Sign:** the architect finds it on Home and Reviews. They untick what doesn't belong, set how much review it needs, and sign one of three answers with a reason: go ahead, use what we have, or not now. Signing needs a recent sign-in, the same as any decision.
6. **Carry on:** the signed page can be copied and sent to a sponsor. arch-desk doesn't send it. Once an idea has the go-ahead, a requester can start a design from it, with the answers passed on.

## How the page is worked out

There's no AI model in it, so a check costs nothing. Code in `apps/api/src/early-check.ts` compares the idea's words with the systems list, the signed designs, the blueprints and the published rules. Each item says where it came from and which words it matched on.

- **Reuse and Rules** show the closest matches, four and six at most. An idea that says assistant, agent or AI also looks for rules about AI. The answers about people's details and customers bring in rules the same way.
- **Path** asks for a full review if it uses AI, touches people's information, serves customers, costs more than $500,000, or nobody knows yet what data it touches. Anything else is a light one.
- **It matches words, not meaning.** A system that does the job but describes it in other words won't show, and something unrelated can. That's what the architect corrects.

The words and the page are sealed in the database. A signed page can't change, and it keeps what the architect took out.
