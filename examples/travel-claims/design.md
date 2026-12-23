# Travel claims agents

For UnderCover. Put together from the documents in the [travel-claims](https://github.com/euginevd/travel-claims) repo at commit 417cc1e, and written as if it isn't built yet.

## Summary

An agent decides routine travel insurance claims, and code pays the small ones. A claims handler decides anything over the limit, anything the agent refers and anything a check holds.

- **Problem:** handlers work through a queue by hand, so simple claims wait days to be paid.
- **Owner:** the head of claims operations, who owns the claims rules and the approval limit. Data governance owns the policy wording and claims manual.
- **Users:** customers make and track claims. Handlers work the queue. AI engineers test and improve the agent.
- **Goal:** decide routine claims as accurately as a handler.

A claim takes the same path every time:

1. A check reads each upload for hidden instructions, and Textract turns receipts into text.
2. The claim agent checks the policy, receipts, history and rules. It can ask a documents specialist or a medical specialist.
3. It records one decision: approve, decline or refer, with reasons.
4. Code works out the payout. A second check in code, the guardian, looks at each approval under the limit, then code pays it once.
5. Everything else goes to a handler, who can sign off, send back or override.

The approval limit is A$1,000. It can be set from A$100 to A$5,000: one handler proposes a change and a senior handler approves it. No agent can pay.

Customers can also ask an assistant about their cover. Handlers have a Copilot that acts as the person who asked, and only after they confirm.

## Diagram

```mermaid
flowchart LR
  CU((Customer)) --> CF[CloudFront and WAF]
  HA((Handler)) --> CF
  EN((AI engineer)) --> CF
  subgraph App account, AWS Sydney
    CF --> AG[API Gateway]
    AG --> API[Claims API, Lambda]
    AG --> CO[Copilot, Lambda]
    API -->|machine token| RT[Claim agent, AgentCore Runtime]
    RT --> GW[AgentCore Gateway, Cedar rules]
    CO --> GW
    GW --> CX[Policy wording and manual]
    RT --> BR[Claude on Bedrock, with guardrails]
    CO --> BR
    API --> DB[(Aurora DSQL)]
    API --> S3[(Receipts, S3)]
    API --> AL[(Audit log, S3 Object Lock)]
    API --> PAY[Payments]
  end
```

## Data

| Data | Class | Rules |
| --- | --- | --- |
| Customer, policy and claim records | Restricted | Stays in Australia, encrypted with the landing zone's keys. The agent reads only its own claim and customer |
| Medical reports and receipts | Restricted, sensitive | Health information under the Privacy Act. Read only for the claim, never in logs |
| Decisions and payouts | Restricted | On the claim's record, with the versions that made them |
| Audit log | Restricted | Hash-chained, with each seal copied once to storage that's locked for seven years |
| Policy wording and claims manual | Internal | Owned by data governance |

- **Claims, documents and receipts are untrusted.** Hidden text must not change a decision. Uploads are scanned for malware and kept off public addresses.
- **Each step sees only what it needs.** The specialists see the receipts or medical evidence they're handed, not the rest of the claim.
- **Memory** has one namespace for each customer, and is used only for that customer.
- Card, tax file and phone numbers are masked before anything is logged. Model logs are masked and kept for 30 days.
- Dev and test use made-up data only.

## Systems

| System | What it's for |
| --- | --- |
| Claims records | Claims, decisions, payouts, letters and the queue |
| Policy system | Policies, plans, add-ons and travellers |
| Policy wording and claims manual | What's covered, and the internal rules. Read only, through the gateway |
| Payments | Payouts to a PayID, called only by code |
| Amazon Bedrock | Claude Sonnet for the claim agent, Haiku for the checks and drafting. Called in Australia over a private endpoint |
| AgentCore Runtime, Gateway, Identity and Memory | Runs the agent, its tools and its identity |
| Amazon Cognito | Customers' sign-in, with multi-factor authentication |
| Entra ID | Staff sign-in through the landing zone, with multi-factor authentication |
| Landing zone | Accounts for dev, test and prod, network, keys, firewall rules, logging and backups |

## Security

- Customers, handlers and engineers each sign in through their own issuer. A customer's token fails the staff API's checks before any role is looked at.
- The API checks the person on every request. The agent's key never stands in for a person.
- Functions run in private subnets behind private endpoints.
- Only images signed by the pipeline are deployed.

## Running it

- **Rollout:** shadow, then assisted, then deciding by itself.
- **When the model or agent is down,** the claim waits, then carries on from its last saved step. A stalled claim is handed back after 90 seconds. Handlers can still decide claims by hand.
- **When the daily model budget is used up,** the agent switches off until the next day.
- **A senior handler can pause payouts,** and the agent has an off switch.
- **A change** to an instruction, tool or model has to pass a test set and a red team.
- **Going back** is a switch to the last good version.
- An exit plan for the outside services isn't written yet.
- One trace follows each claim.
