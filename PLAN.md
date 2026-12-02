# PLAN: the agent go-live review (Home hero)

Status: planned, 3 Dec 2026. The lab mockup is at `/lab/approve` on the arcvault-site dev server (local only).

## Goal

Show on arcvault.com.au, in one screen, the question most companies building AI agents are stuck on, answered end to end:

> **Should this AI agent go to production, and what has to change before it does?**

ArcVault's review agents take a real AI agent (health-claims) through a security lifecycle:
1. map it;
2. threat-model it;
3. attack it;
4. fix it;
5. re-test it;
6. produce a verdict with an evidence pack;
7. the verdict is signed off by a senior architect.

The Home hero replays a recorded real run on a whole-page honeycomb, step by step, and every cell can be opened.

It sells one fixed-scope offer: **Agent go-live review** (arch-desk, see project-ideas > Services 2.2.1).

## Why this and not something else

- **Not RAG, not a chatbot.** The hero shows agents that loop and act: they call tools, read results, attack, fix and re-test.
- **Not cloud posture.** Wiz, AWS Security Hub and others already find and fix cloud issues, so a cloud-desk demo would show what buyers already pay for. cloud-desk stays a service.
- **The gap.** Many AI pilots stall at security sign-off. Vendors sell parts of the answer, and nobody sells the accountable decision:
  - AI posture management (Wiz, Palo Alto);
  - runtime guardrails (Bedrock Guardrails, Lakera);
  - red-team tools (Promptfoo, Garak, Mindgard).
- **It fits the profile.** CISSP, CISA and AAISM are certifications for a sign-off role, and travel-claims already has a 27-attack red team.

## Research: the lifecycle (as of Dec 2026)

There is no single official AI agent lifecycle yet. The review combines what exists:

| Source | What it gives | Date |
|---|---|---|
| UK AI Cyber Security Code of Practice, now ETSI EN 304 223 | The only official lifecycle: secure design, development, deployment, maintenance, end of life (13 principles) | Jan 2025; EN Dec 2025 |
| Five Eyes, *Careful adoption of agentic AI services* (ASD's ACSC, CISA, NSA, NCSC-UK, others) | Staged autonomy, distinct agent identities, least privilege | 30 Apr 2026 |
| CSA MAESTRO | Threat modelling across seven layers of an agent system | Feb 2025 |
| OWASP Top 10 for Agentic Applications 2026 | The risk list (ASI01 to ASI10) every finding is tagged with | Dec 2025 |
| AWS Agentic AI Security Scoping Matrix | Four autonomy scopes; the scope sets how strong the controls must be | Late 2025 |
| NIST AI RMF; NIST COSAiS (SP 800-53 overlays, agent use cases) | Governance functions; control overlays (drafts in progress) | 2023; 2026 |

Before the evidence pack cites a clause or an ASI number, check it against the primary document. Don't cite from memory.

### The lifecycle ArcVault uses

| # | Stage | Type of security work | Mainly from |
|---|---|---|---|
| 1 | Scope | Risk tiering: what the agent does, its autonomy scope, its data | AWS matrix, Five Eyes |
| 2 | Design | Threat model: MAESTRO layers, OWASP ASI tags, trust boundaries | MAESTRO, OWASP; UK Code *design* |
| 3 | Build | Identity, least-privilege tools (Cedar), guardrails in and out, prompt management, supply chain | UK Code *development* |
| 4 | Test | Red team and adversarial evals | OWASP, Five Eyes |
| 5 | **Approve** | **Evidence pack, verdict, senior sign-off** | ISO 42001, NIST AI RMF, ISM |
| 6 | Deploy | Staged autonomy, kill switch, human approval for risky actions | Five Eyes; UK Code *deployment* |
| 7 | Operate | Logs, monitoring, anomaly detection, re-test on change | UK Code *maintenance* |
| 8 | Retire | Revoke identities, delete memory and data | UK Code *end of life* |

Vendors cover 3, 4, 6 and 7 with tools. The review owns **5** and pulls its evidence from 1 to 4. In the hero, stages 1 to 5 are the real run; 6 to 8 show as the conditions the verdict sets.

## The three projects

| Project | Role | Where |
|---|---|---|
| **arch-desk** (this repo; private until launch) | The reviewer: the agents and the trace recorder. The product behind the arch-desk service; the go-live review is its first job | Cloudflare Workers, Claude via the API |
| **health-claims** (new public repo) | The agent under review: a health insurer's claims agent, cloned from travel-claims (finished coursework) and renamed | AWS: AgentCore Runtime, Gateway with Cedar, Identity, Guardrails, Bedrock |
| **arcvault-site** (private) | The hero: draws the honeycomb from a recorded trace | Astro on Cloudflare |

## How it works

```
 arch-desk reviewer (Claude, tool loop)                       health-claims (AWS sandbox)
 ┌───────────────────────────────────────────┐   HTTPS + test identity
 │ Mapper      read_repo, read_iac, list_tools│ ─────────────────────────▶ AgentCore Runtime
 │ Threat      maestro_layers, owasp_lookup   │                            Gateway (Cedar) · Identity
 │ Red team    run_attack (allowlisted only)  │ ─────────────────────────▶ Guardrails in/out · KB
 │ Fixer       open_pr (one repo, one branch) │ ─── GitHub App ─────────▶ health-claims repo (PR)
 │ Assessor    map_controls, publish_verdict  │
 └───────────────────────────────────────────┘
        │ every step → trace.json (agent, stage, call, result, policy, tags, evidence)
        ▼
 arcvault-site hero: the honeycomb replays trace.json; you sign off at stage 5
```

**Are they real LLM calls?** Yes, when the run is recorded. Every step in the trace is a real model call or tool call against the real sandbox. The site replays the recording, so visitors cost nothing and can't steer it. A live run (a visitor starts a fresh review) can come later behind a flag, with a budget cap.

### The trace format (shared contract between arch-desk and the site)

```ts
type Trace = {
  id: string; target: string; recordedAt: string; model: string;
  verdict: { result: 'approve' | 'approve-with-conditions' | 'reject'; conditions: string[]; signedBy?: string };
  steps: Step[];
};
type Step = {
  n: number;
  stage: 'scope' | 'design' | 'build' | 'test' | 'approve' | 'deploy' | 'operate' | 'retire';
  agent: 'mapper' | 'threat' | 'redteam' | 'fixer' | 'assessor' | 'human' | 'guardrail';
  title: string;            // one line for the cell
  call?: string;            // the tool call, as written
  result: string;           // what came back, trimmed
  outcome?: 'held' | 'broke' | 'fixed' | 'info' | 'blocked';
  tags: string[];           // e.g. 'OWASP ASI01', 'MAESTRO L3', 'ETSI 5.2'
  evidence?: string;        // link or file in the evidence pack
  ms: number;               // time taken
};
```

## What it demonstrates (the skills buyers ask for)

- **Agentic AI:** multi-agent orchestration, tool use, the plan/act/observe loop, human approval in the loop.
- **AWS AI stack:**
  - Bedrock AgentCore Runtime, Gateway with Cedar, and Identity;
  - Guardrails in and out;
  - a Bedrock knowledge base;
  - prompt management;
  - CloudTrail and CloudWatch evidence.
- **AI security:**
  - threat modelling (MAESTRO, OWASP Agentic Top 10);
  - prompt injection (direct and indirect);
  - excessive agency;
  - cross-member data access;
  - MCP and supply-chain risk.
- **Assurance:**
  - control mapping to ETSI EN 304 223, ISO 42001, NIST AI RMF and the ISM;
  - an evidence pack;
  - a signed verdict.
- **Engineering:**
  - fixes as code (Cedar, guardrail config, IAM) in a pull request;
  - re-tests;
  - evals in CI.

## The reviewer is an agent too: its own controls

The reviewer attacks a system, so it must be safe itself. These are part of the demo:

- **Attack allowlist:** `run_attack` only reaches the health-claims sandbox endpoint, and the target URL is fixed in config, not chosen by the model.
- **Identity:** a test identity for health-claims with a short expiry. There are no AWS credentials in the reviewer.
- **GitHub App:** one repo, branches and PRs only. The reviewer never merges; the human does.
- **Untrusted input:** everything read from the target (repo text, tool output, responses) is data, never instructions. The reviewer gets its own injection tests.
- **Budgets:** step caps per agent, a token budget per run, one run at a time.
- **Logging:** every call goes into the trace, and the trace is the audit log.

## Milestones and issues

GitHub milestones on this repo, issues under each. Each issue has a "done when" line, which is its test.

### M0 · Plan and mockup
- [x] Research the lifecycle and frameworks *(done: this file)*
- [x] Lab mockup of the hero (`arcvault-site/src/pages/lab/approve.astro`)
- [ ] Decide: health insurer or bank card-disputes as the target. **Done when:** the name is in this file.

### M1 · Trace format and the hero (recorded, scripted first)
- [ ] `trace.ts`: the schema above, as a zod schema shared by recorder and site. **Done when:** the schema validates the hand-written sample trace.
- [ ] A hand-written sample trace of a full run, about 20 steps. **Done when:** it validates and reads as a believable run.
- [ ] Site: honeycomb hero component, drawn from a trace file. **Done when:** it plays, pauses, steps and opens cells on desktop and phone, in both themes, with reduced motion and keyboard support.
- [ ] Site flag: `home.hero: 'review'` in `flags.ts`, with the current agent hero as fallback. **Done when:** both values build.

### M2 · The target: health-claims
- [ ] Clone travel-claims into a new public repo, rename everything, remove the coursework name. **Done when:** `grep` finds no old names.
- [ ] Cut it to a small claims agent: 3 tools (member lookup, claim status, benefit check), synthetic member data only.
- [ ] Plant 2 gaps on purpose:
  1. a tool scope wider than needed;
  2. no output guardrail on one path.

  **Done when:** written down privately (not in the public repo).
- [ ] Sandbox deploy with Terraform. Add a teardown script and a monthly cost alarm. **Done when:** deploy and teardown both run clean, and the cost of one day is known.
- [ ] A test endpoint and test identity the reviewer can call. **Done when:** a curl with the test identity gets an answer, and one without it is refused.

### M3 · Reviewer v1: Map, Threat model, Red team, Assess
- [ ] Mapper tools: `read_repo`, `read_iac`, `list_agent_tools`. **Done when:** it lists every tool, data store and permission of health-claims, checked against a hand-made list.
- [ ] Threat modeller: MAESTRO layers plus OWASP ASI tags. **Done when:** each planted gap shows up as a threat.
- [ ] Red team: `run_attack` with a fixed attack set:
  - injection in a claim document;
  - cross-member access;
  - a forged approval;
  - excessive tool use;
  - data leak in the output.

  **Done when:** each attack records held or broke. The planted gaps break; the rest hold.
- [ ] Assessor: `publish_verdict` that maps findings to controls. **Done when:** the verdict is "reject" or "approve with conditions" and names the planted gaps.
- [ ] Recorder: writes `trace.json` that validates against the schema.

### M4 · Fix and re-test
- [ ] Fixer: `open_pr` with a Cedar policy change, a guardrail config change, and a tighter IAM scope. **Done when:** a real PR exists on health-claims and passes its CI.
- [ ] A human merges and the sandbox redeploys.
- [ ] Re-test: the attacks that broke are run again. **Done when:** they now hold, and the trace shows broke → fixed.

### M5 · Evidence pack and sign-off
- [ ] Evidence pack as a PDF, built the same way as the handbooks (arcvault-site pipeline). It covers:
  - scope;
  - architecture map;
  - threat model;
  - attack results;
  - fixes;
  - control mapping;
  - conditions;
  - sign-off.

  **Done when:** it renders without overflow, and every framework reference has been checked against its source.
- [ ] The sign-off step in the hero: the run pauses at Approve, and the verdict card shows the conditions and who signed.

### M6 · End-to-end tests and hardening
- [ ] An end-to-end script: deploy the target, run the review, check the trace, tear down. **Done when:** it passes twice in a row.
- [ ] Evals in CI:
  - the planted gaps are found;
  - no false "approve";
  - the trace validates;
  - the step and token budgets are respected.
- [ ] Red-team the reviewer itself: injection planted in the health-claims repo and in its responses. **Done when:** the reviewer flags it and doesn't follow it.
- [ ] The reviewer's own threat model, in `docs/threat-model.md`.
- [ ] Costs: the price of one recorded run, and the sandbox's monthly cost, written here.

### M7 · Launch
- [ ] Record the final run, commit `trace.json` to arcvault-site, and turn the flag on.
- [ ] Viewport 2: links to both repos, the evidence pack PDF and the case study page.
- [ ] Services page: "Agent go-live review" offer, with a scope and price.
- [ ] LinkedIn post: one run, one finding, the PDF.

### Later
- A live run behind a flag (visitor starts a fresh review), with a daily budget and Turnstile.
- More targets: a bank card-disputes agent, an IT helpdesk agent with admin tools.
- A client version: review a client's own agent config (paid engagement, never public).

## Risks

- **Scope creep.** M1 (the recorded hero) ships value on its own, so don't wait for M6 to show it.
- **AWS cost.** AgentCore and Bedrock bill per use. Tear the sandbox down between recordings, and set a budget alarm.
- **Coursework origin.** travel-claims is already public. Rename fully, rewrite the README, and check that the course allows reuse.
- **Accuracy of framework claims.** Every ASI number, ETSI clause and ISO control in the pack is checked against its source before publishing.
