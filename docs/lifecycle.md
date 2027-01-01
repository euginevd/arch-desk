# From approved money to a system switched off

What happens after a business case is signed. [Requests](requests.md) covers everything before it, and [AI reviewers](ai-reviewers.md) covers how a design is reviewed.

arch-desk shows where things are up to and who's next. It doesn't plan a project, hold a budget or run a system. Each step has a person's name on it.

| Phase | Who | What they do here |
| --- | --- | --- |
| Mobilise | Project manager | Picks up a request once its money is approved, and records the team, the signed plan and the money being released |
| Design | Solution architect, then a reviewer | One sends the design in and the other decides. A security reviewer opens it on its threats |
| Build and test | Delivery lead | Picks up a signed design, works through its conditions and must-haves, and puts it live |
| Transition | Reviewer | With AI testing on, looks at a light first test of an AI system and signs whether it can go live |
| Operate | Lead reviewer | Sees every live system, its dates, its risks and when each decision is checked again |

Project manager and Delivery lead each have a [switch](features.md). With one off, the work goes straight to the next step.

## Build and test

The delivery lead gets a build pack from the signed design: its conditions, the threats to answer and each must-have.

- **Requirement to test:** each must-have shows the part of the design that meets it and the test that proves it.
- **This changed:** the delivery lead says when what's being built no longer matches the design, and the solution architect sends a new version.
- **Go live:** they record who agreed and when. Like the other approvals, it's a note of a decision made outside arch-desk.

With [AI testing](analysts.md) on, an AI system also needs that decision signed first. With it off, nothing of it shows and going live works the same.

After go-live, the sponsor is asked whether the benefits in the business case showed up.

With [Software Factory](software-factory.md) on, AI agents can build a small web app from the signed design. A security reviewer approves its release, and its test results fill in the must-haves.

## Fast lane

A low-risk design that follows an approved pattern can skip the full review. The solution architect picks the pattern as they submit.

1. The Solution reviewer checks the whole design by itself, against the pattern and every other rule.
2. If it finds nothing above advice, its answer goes to the reviewer as the draft.
3. If it finds anything worse, or can't finish, the design gets the full review with all five.

A person still signs. A design with AI in it always gets the full review, and so does one that has come back. The choice is the solution architect's word that it's low risk, and the reviewer sees which pattern they named.

## Security

A reviewer who specialises in security has a **security** tag, set under **Users and roles**. Their designs open on Threats. They can change a threat, add one the AI missed and sign the threat model. What the AI wrote is kept beside each change.

**Security risks** lists every threat nobody has answered and every exception to a security rule, in one place. They get an email before a security exception runs out.

## Systems

One list of every system, from your rules on GitHub and the designs signed here. Nothing is typed in twice.

| What it shows | Where it comes from |
| --- | --- |
| Planned, live, phased out from and end dates | The system's own file, or the request for one built here |
| Keep, improve, replace or retire | The signed portfolio plan, then the system's own file |
| Open threats, exceptions and conditions | The records here |
| AI | The design says it uses AI |
| When its decision is checked again | The signed decision |

- **Near its end:** a system whose support ends within a year has a button that starts a request to retire or replace it.
- **Capabilities:** what the organisation does, with the systems behind each one. It comes from the table with a Capability and a Systems column in `docs/business.md`. One with more than one system says so.
- **Roadmap:** what's being built, and what goes live, is phased out or ends in the next two years. It's worked out from the dates.

The lines a system's file can have are in [Planners](planners.md).

### Systems with AI

arch-desk isn't your AI inventory. **Export AI systems** gives a CSV file to load into the one you use, with each system's owner, conditions, accepted risks and review date. An admin can put that inventory's address in Workspace, and Systems then links to it. Nothing is sent anywhere by itself.

## Decisions to check again

Each signed decision comes back to the lead reviewer after 12 months. They say whether it still holds or needs changing, why, and when to look again. The signed record never changes. If it needs changing, its team sends a new version of the design.
