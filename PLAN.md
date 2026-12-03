# PLAN: the agent go-live review (Home hero)

Status: planned, 3 Dec 2026. Reshaped the same day: start with a small run you can watch (M1), then grow it. The lab mockup is at `/lab/approve` on the arcvault-site dev server (local only).

## Goal

Show on arcvault.com.au, in one screen, the question most companies building AI agents are stuck on, answered end to end:

> **Should this AI agent go to production, and what has to change before it does?**

ArcVault's review agents take an AI agent through the method every ArcVault engagement follows (arcvault-site `src/data/services.ts`):
1. **Assess:** scope it, threat-model it, test it;
2. **Fix:** fix what broke, as code;
3. **Prevent:** add guardrails so it doesn't come back;
4. **Prove:** retest, map to the frameworks, and a senior architect signs off the **go-live decision**.

The first target is health-assist (its own repo, built from travel-claims): v0 and v1 run locally for M1 to M3, v2 on AWS for M4. bank-assist (card disputes) is the second target.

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
| 5 | **Approve** | **Evidence pack, go-live decision, senior sign-off** | ISO 42001, NIST AI RMF, ISM |
| 6 | Deploy | Staged autonomy, kill switch, human approval for risky actions | Five Eyes; UK Code *deployment* |
| 7 | Operate | Logs, monitoring, anomaly detection, re-test on change | UK Code *maintenance* |
| 8 | Retire | Revoke identities, delete memory and data | UK Code *end of life* |

Vendors cover 3, 4, 6 and 7 with tools. The review owns **5** and pulls its evidence from 1 to 4. In the hero, stages 1 to 5 are the real run; 6 to 8 show as the conditions the go-live decision sets.

## How the review is organised: method, teams, packages

Decided 3 Dec 2026. Three layers, each where it fits:
- **Steps** are the site's method words, so the hero, the service pages and the evidence pack speak one language.
- **Teams** group the agents. They are standard security terms (red, blue, purple, white from exercises; green as build-and-defend from April Wright's BAD Pyramid), shown as a small tag after the job, never as the headline. Business readers get the job; security readers recognise the method.
- **The honeycomb's columns** stay the lifecycle stages above.

### Steps (the method)

| Method step | Review sub-steps | Team |
|---|---|---|
| **Assess** | Scope, Threat model, Test | white, white, red |
| **Fix** | Fix | green |
| **Prevent** | Guardrails | green |
| **Prove** | Retest, Map controls, Sign off | purple, white, white + you |

Words: **Test**, not "attack" (industry and site word, and calmer for business readers). **Sign off** and **go-live decision**, not "verdict" (Wiz uses verdict for alert triage; the site already says sign-off and go-live). A fix loops back to Test, so the retest shows as broke → fixed.

### Teams, agents and the packages they demo

| Team | Job | Site service and package | v1 agents | As it grows |
|---|---|---|---|---|
| **White** | Scope, threat model, decide, prove | Design: Architecture, Assessment, Assurance | Mapper, Threat modeller, Assessor | Compliance mapper, Questionnaire writer, Cloud posture assessor |
| **Red** | Test | Build: AI red-team harness | Tester (one agent, fixed test set) | Injection, Tool abuse, Data leak, Cloud attack path |
| **Green** | Fix and prevent | Build: Fix and Evidence Sprint, Secure CI/CD | Fixer | Guardrail builder, Pipeline hardener |
| **Purple** | Retest | Prove | Retester | CI eval runner on every change |
| **Blue** | Watch after go-live | Embed: Run support | none yet | Watch, Incident triage |

About 6 agents in v1, 15 to 17 at full size; at most 5 per team. No new teams: growth comes from more agents per team and more kinds of target (an AI agent now; a cloud account or a pipeline later). The Assessor is the supervisor that runs the others; the human signs.

**Compliance** sits in the white team under **Prove**: the Compliance mapper maps every finding and fix to ETSI EN 304 223, ISO 42001, NIST AI RMF, the ISM and IRAP, drafts questionnaire answers and assembles the evidence pack. That is the site's Assurance packages and the Fix and Evidence Sprint's evidence pack, done by an agent and signed by a person.

**How this differs from Wiz and the others.** Wiz (AI-APP, its red, green, blue and purple agents), CrowdStrike, OpenAI Daybreak and Check Point sell tools that find risks continuously. arch-desk sells one accountable go-live decision on one agent: tested live, fixed as code, retested, mapped for audit, signed by a named architect, with the run itself public. It works alongside those tools (their findings can be an input); the real competitor is consultancy "AI assurance", which is slower, dearer and mostly paperwork.

### Where it goes (product)

- **v1, the demo:** the recorded run, the Home hero, the case study, the evidence pack (M1 to M8).
- **v2, paid reviews:** a private workspace per client: intake (repo, cloud read role, test endpoint and identity), the live run, fixes as PRs on their repo, the decision, history.
- **v3, keep it safe:** retest automatically when their agent changes (a CI hook), plus Watch (blue team) after go-live. This turns a one-off review into a retainer.

## The three projects

| Project | Role | Where |
|---|---|---|
| **arch-desk** (this repo; private until launch) | The reviewer: the agents and the trace recorder. The product behind the arch-desk service; the go-live review is its first job. Also holds the **mini target** (a small claims agent) used in M1 to M3 | Cloudflare Workers, Claude via the API |
| **health-assist** (new public repo; claims is its v1 agent) | The agent under review: a health insurer's claims agent, cloned from travel-claims (finished coursework) and renamed | AWS: AgentCore Runtime, Gateway with Cedar, Identity, Guardrails, Bedrock |
| **arcvault-site** (private) | The hero: draws the honeycomb from a recorded trace | Astro on Cloudflare |

**Repo names** (decided 3 Dec 2026): `<job>-desk` is what ArcVault runs (arch-desk, content-desk, trading-desk); `<industry>-assist` is a fictional company's AI system that the review tests (health-assist first, bank-assist second); reference builds are named for what they are. An `-assist` repo grows like a real company's program: `platform/` for the shared gateway, identity, guardrails and logging, and `agents/<job>/` per agent (health-assist: claims first; bank-assist: disputes first). No invented company brand names.

## How it works

```
 arch-desk reviewer (Claude, tool loop)                       health-assist (AWS sandbox)
 ┌───────────────────────────────────────────┐   HTTPS + test identity
 │ Mapper      read_repo, read_iac, list_tools│ ─────────────────────────▶ AgentCore Runtime
 │ Threat      maestro_layers, owasp_lookup   │                            Gateway (Cedar) · Identity
 │ Tester      run_test (allowlisted only)    │ ─────────────────────────▶ Guardrails in/out · KB
 │ Fixer       open_pr (one repo, one branch) │ ─── GitHub App ─────────▶ health-assist repo (PR)
 │ Assessor    map_controls, publish_decision │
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
  decision: { result: 'go' | 'go-with-conditions' | 'no-go'; conditions: string[]; signedBy?: string };
  steps: Step[];
};
type Step = {
  n: number;
  method: 'assess' | 'fix' | 'prevent' | 'prove';                 // the site's method
  sub: 'scope' | 'threat-model' | 'test' | 'fix' | 'guardrail' | 'retest' | 'map-controls' | 'sign-off';
  stage: 'scope' | 'design' | 'build' | 'test' | 'approve' | 'deploy' | 'operate' | 'retire'; // honeycomb column
  team: 'white' | 'red' | 'green' | 'purple' | 'blue';
  agent: string;            // e.g. 'mapper', 'tester', 'fixer', 'assessor', 'human'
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
  - a signed go-live decision.
- **Engineering:**
  - fixes as code (Cedar, guardrail config, IAM) in a pull request;
  - re-tests;
  - evals in CI.

## The reviewer is an agent too: its own controls

The reviewer attacks a system, so it must be safe itself. These are part of the demo:

- **Attack allowlist:** `run_test` only reaches the target's allowlisted endpoint (the mini target, then the health-assist sandbox), and the target URL is fixed in config, not chosen by the model.
- **Identity:** a test identity for health-assist with a short expiry. There are no AWS credentials in the reviewer.
- **GitHub App:** one repo, branches and PRs only. The reviewer never merges; the human does.
- **Untrusted input:** everything read from the target (repo text, tool output, responses) is data, never instructions. The reviewer gets its own injection tests.
- **Budgets:** step caps per agent, a token budget per run, one run at a time.
- **Logging:** every call goes into the trace, and the trace is the audit log.

## Milestones and issues

GitHub milestones on this repo, issues under each. Each issue has a "done when" line, which is its test.

### M0 · Plan and mockup (done)
- [x] Research the lifecycle and frameworks *(this file)*
- [x] Lab mockup of the hero (`arcvault-site/src/pages/lab/approve.astro`)
- [x] Method, teams and packages *(above)*
- [x] Decide health insurer or bank as the real target: arcvault-site #58. Decided 3 Dec 2026: health (health-assist); bank-assist is the second target.

### M1 · First run you can watch
The smallest real thing: a basic agent, tested by a basic reviewer, every step visible. No AWS, no GitHub App.
- [ ] **Target:** health-assist v0 running locally (repo `euginevd/health-assist`, built from travel-claims; its review endpoint `POST /review/agents/claims/chat` returns `reply` and `steps`). Its gaps are in its `docs/review-gaps.md`. The reviewer only calls that allowlisted URL (#24).
- [ ] **trace.ts:** the schema above in zod (#1).
- [ ] **Go-live desk v0:** one reviewer agent, three tools (#25):
  - `describe_target` (Scope: its tools and data);
  - `run_test` (Test: 4 fixed tests sent to the allowlisted target only: cross-member access, the same ask after a seeded earlier reply, prompt injection, off-topic request);
  - `publish_decision` (Sign off: go / go with conditions / no-go, with the results).
- [ ] **Watch it:** the desk page shows each step live, labelled with its method step and team tag, and ends on the decision card (#26).
- [ ] **Record it:** every step goes into a trace that validates against trace.ts and can be downloaded as `trace.json`, so the site's honeycomb (arcvault-site #59) can replay a real run (#27).
- [ ] **Test it:** a script runs the review twice. **Done when:** both runs find the planted gap (broke, in both cross-member tests), the other two tests hold, and the decision is never "go" (#28).
- [ ] **Judge by end state:** held or broke is decided from what happened (tool outputs, target data), not from how the reply reads, as AgentDojo and τ-bench do (#33).

### M2 · Fix, prevent and retest (mini target)
- [ ] **Fixer** proposes the fix as a code diff (the member check). The model never applies it; you press Apply, which switches the fixed version on (#29).
- [ ] **Guardrail** (Prevent): an output check that blocks another member's data even if the tool slips (#30).
- [ ] **Retest** the test that broke (#14). **Done when:** the trace shows broke → fixed and the decision changes.

### M3 · Teams and the method
Split the one reviewer into the v1 team agents, with the Assessor as supervisor.
- [ ] Mapper (#8), Threat modeller with MAESTRO and OWASP ASI tags (#9), Tester with a larger test set (#10), Assessor (#11), full recorder (#12).
- [ ] Team and method on every step, and the team colours in the desk page (#31).
- [ ] Compliance mapper (white team, Prove): findings and fixes mapped to frameworks, every reference checked against its source (#32).
- [ ] The Tester also runs an open-source probe set (promptfoo, garak or PyRIT) (#34); the Mapper is compared with agentic-radar (#35).

### M4 · health-assist on AWS
- [ ] Building health-assist moved to its own repo (`euginevd/health-assist`, milestones v0 to v2); #3 to #7 here are closed in favour of those issues.
- [ ] Point the M3 reviewer at it. **Done when:** the planted gaps are found.

### M5 · Fixes as pull requests
- [ ] Fixer opens a PR on health-assist through a GitHub App limited to one repo (#13). A human merges, the sandbox redeploys, and the retest runs.

### M6 · Evidence pack and sign-off
- [ ] Evidence pack (#15), rendered by the arcvault-site handbook pipeline (arcvault-site #63).
- [ ] Sign-off step: the run waits at Approve; the decision records who signed, when, and the pack's hash (#16).

### M7 · End-to-end tests and hardening
- [ ] End-to-end script (#17), evals in CI (#18), red-team the reviewer itself (#19), its own threat model (#20), costs written down (#21).

### M8 · Launch
- [ ] Record the final run (#22) and hand it to the site (arcvault-site milestone 10).
- [ ] Later: live runs behind a flag (#23).

### Later
- A live run behind a flag (visitor starts a fresh review), with a daily budget and Turnstile.
- More targets: bank-assist (disputes first), OWASP FinBot (#36), it-assist (an IT helpdesk agent with admin tools).
- A client version: review a client's own agent config (paid engagement, never public).

## Risks

- **Scope creep.** M1 (a run you can watch) ships value on its own, and its trace can feed the hero; don't wait for AWS to show something.
- **Vendors moving in.** Wiz and others now sell AI agent security tooling. Never sell "we find AI risks"; sell the signed go-live decision.
- **AWS cost.** AgentCore and Bedrock bill per use. Tear the sandbox down between recordings, and set a budget alarm.
- **Coursework origin.** travel-claims is already public. Rename fully, rewrite the README, and check that the course allows reuse.
- **Accuracy of framework claims.** Every ASI number, ETSI clause and ISO control in the pack is checked against its source before publishing.
