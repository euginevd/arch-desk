# AML alert triage agents

For Reef Bank. Put together from the documents in the [aml-agents](https://github.com/euginevd/aml-agents) repo at commit 9f8ebf6, and written as if it isn't built yet.

## Summary

Agents gather the evidence for each anti-money laundering (AML) alert and draft a suspicious matter report (SMR), or a rationale for closing the alert. An analyst makes every decision and lodges every report by hand.

- **Problem:** monitoring raises thousands of alerts a day, and most are false positives. Analysts spend most of their time gathering evidence from several systems while the reporting deadline runs.
- **Owner:** the head of financial crime. The compliance officer owns the AML program, the knowledge base and the report format.
- **Users:** AML analysts, investigators and the quality team.
- **Success is measured by** time per alert, the share of drafts analysts accept and reports lodged on time.
- **What doesn't change:** transaction monitoring, case management, screening and lodging.

Every alert takes the same path:

1. Triage names the pattern and sets the evidence plan.
2. Diligence, Transactions and Screening gather evidence side by side, in up to three rounds.
3. Drafter writes the report from their findings, and every sentence cites one.
4. Code checks each amount and date against its source. Checker reads the draft for completeness and tipping-off risk. A fail goes back to Drafter, at most twice.
5. The workflow stops until the analyst approves, closes, escalates or rejects.

An approval is tied to the alert and the draft's hash, so it can't be used again. No agent has a tool to lodge a report.

## Diagram

```mermaid
flowchart LR
  subgraph Bank
    CS[Case system]
    BS[Core banking, customer and KYC, screening]
  end
  subgraph App account, AWS Sydney
    EB[EventBridge] --> SF[Step Functions workflow]
    SF --> RT[Six agents, AgentCore Runtime]
    RT --> GW[AgentCore Gateway]
    RT --> BR[Bedrock, Australian inference profile]
    RT --> GR[Guardrails]
    SF --> KB[Knowledge base]
  end
  subgraph Landing zone
    NET[Network hub, endpoints and firewall]
    LOG[Log archive and SIEM]
  end
  CS -->|alert assigned| EB
  GW -->|read only| BS
  SF -->|draft, evidence and verdict| CS
  RT -.-> NET
  SF -.-> LOG
  CS --> AN((Analyst))
  AN -->|lodges by hand| AU[AUSTRAC Online]
```

## Data

| Data | Class | Rules |
| --- | --- | --- |
| Customer, KYC and transaction records | Restricted | Stays in Australia, encrypted with keys the bank holds, read only |
| Alerts, findings, drafts and reports | Restricted, highest sensitivity | Tipping-off risk: only the AML team and the agents on that alert see them |
| Audit record | Restricted | Kept for seven years in storage that can't be changed |
| Policy and pattern guides | Internal | Knowledge base only |

- **Each step sees only what it needs.** Drafter sees checked findings, never raw records or payment text. Screening sees names, dates of birth and countries, never balances.
- **Masked before any prompt:** card and account numbers to the last four digits. Tax file, passport and licence numbers are removed. Guardrails filter personal details again on the way in and out.
- **Payment references are untrusted.** Test data carries planted instructions, so every run tests for them.
- **Every finding names its source:** system, record, field and value. An auditor can trace any sentence in a report back to the record.
- **Memory lasts one case.** Nothing carries across customers.
- Model calls stay in Sydney and Melbourne.
- Dev and test use made-up data only.

## Systems

| System | What the agents do with it |
| --- | --- |
| Case system | The workflow reads the assigned alert and saves the draft. Closing needs the analyst's approval |
| Core banking | Transactions reads accounts on the alert, and ones the money reached |
| Customer and KYC records | Diligence reads the people on the alert, and leads found in this run |
| Screening | Read only, on a pinned version of each list |
| Amazon Bedrock | Claude Haiku for Triage, Sonnet for the investigators and Drafter, Opus for Checker where Australia offers it. Each version is pinned |
| AgentCore Runtime, Gateway, Identity and Policy | One container and one identity for each agent. Cedar rules, checked outside the model, say which tool each may call |
| Step Functions | Runs the fixed order and waits for the analyst |
| Entra ID | Analysts' sign-in. The analyst's identity goes with each tool call, so an agent sees no more than they could |
| Landing zone | Accounts for dev, test and prod, network, endpoints, logging and keys |

## Security

- Private subnets only, with no route to the internet. Traffic out goes through the hub's firewall, and it's denied by default.
- Credentials are short-lived and tied to one alert. None is in code or settings.
- Runs are held to a step limit and a token cap.
- A kill switch sends every alert straight to analysts. Each agent has its own switch too.
- Images are scanned and signed before they're deployed.

## Running it

- **Rollout:** shadow, then assisted, then scale. The pilot is retail customers only, starting with structuring alerts.
- **When something fails,** the alert goes to an analyst for manual work, with a banner that says what's missing. The deadline clock never pauses for the agents.
- **An undecided alert** is raised with the team leader when one business day is left, or 12 hours for terrorism financing.
- **A change** to a prompt, tool or model is a pull request that has to pass the test set. A model change also needs sign-off from model risk, and runs in shadow first.
- **Going back** is a redeploy of the last version. Every draft records the agent, prompt and model versions that made it.
- One trace follows each alert.
