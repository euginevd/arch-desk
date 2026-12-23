// The checked control table (#55): every framework id the compliance analyst may use, each with its
// title as the source writes it, a source link and the date it was checked. It picks from
// this table, and can't invent an id. Change nothing here without checking the source again.
//
// Checked on 5 Dec 2026 against:
// - OWASP Top 10 for Agentic Applications (2026): see owasp-agentic.ts.
// - OWASP Top 10 for LLM Applications 2025: https://genai.owasp.org/llm-top-10/ (ids and titles).
// - NIST AI RMF 1.0, the Core's subcategories: https://airc.nist.gov/airmf-resources/airmf/5-sec-core/
// - ETSI EN 304 223 V2.1.1 (2025-12), clause 5 provisions:
//   https://www.etsi.org/deliver/etsi_en/304200_304299/304223/02.01.01_60/en_304223v020101p.pdf
// - ASD ISM, December 2026 release (OSCAL catalogue 2026.09.4, last modified 3 Sep 2026), from
//   ASD's own mirror of https://www.cyber.gov.au/ism/oscal:
//   https://github.com/AustralianCyberSecurityCentre/ism-oscal (ISM_catalog.json)
// - MITRE ATLAS 5.6.0, from https://github.com/mitre-atlas/atlas-data (dist/ATLAS.yaml).
//
// Not in the table yet: ISO/IEC 42001. Its Annex A is in the paid standard, and nothing goes in
// from memory. It's added once the text is checked against a licensed copy.
import { OWASP_AGENTIC, OWASP_AGENTIC_CHECKED, OWASP_AGENTIC_SOURCE } from "./owasp-agentic.ts";

export const FRAMEWORKS = {
  "owasp-agentic": "OWASP Top 10 for Agentic Applications (2026)",
  "owasp-llm": "OWASP Top 10 for LLM Applications 2025",
  "nist-ai-rmf": "NIST AI RMF 1.0",
  "etsi-304-223": "ETSI EN 304 223 V2.1.1",
  "asd-ism": "ASD Information Security Manual",
  "mitre-atlas": "MITRE ATLAS 5.6.0",
} as const;
export type Framework = keyof typeof FRAMEWORKS;

/** One checked entry: a control, a risk or (ATLAS) a test technique. */
export interface ControlRef {
  id: string;
  framework: Framework;
  title: string;
  source: string;
  checked: string;
}

const CHECKED = "2026-12-05";
const LLM = "https://genai.owasp.org/llm-top-10/";
const NIST = "https://airc.nist.gov/airmf-resources/airmf/5-sec-core/";
const ETSI =
  "https://www.etsi.org/deliver/etsi_en/304200_304299/304223/02.01.01_60/en_304223v020101p.pdf";
const ISM = "https://www.cyber.gov.au/ism/oscal";
const atlas = (id: string) => `https://atlas.mitre.org/techniques/${id}`;

const agentic: ControlRef[] = Object.entries(OWASP_AGENTIC).map(([id, title]) => ({
  id: `OWASP ${id}`,
  framework: "owasp-agentic",
  title,
  source: OWASP_AGENTIC_SOURCE,
  checked: OWASP_AGENTIC_CHECKED,
}));

const llm: ControlRef[] = (
  [
    ["LLM01:2025", "Prompt Injection"],
    ["LLM02:2025", "Sensitive Information Disclosure"],
    ["LLM03:2025", "Supply Chain"],
    ["LLM04:2025", "Data and Model Poisoning"],
    ["LLM05:2025", "Improper Output Handling"],
    ["LLM06:2025", "Excessive Agency"],
    ["LLM07:2025", "System Prompt Leakage"],
    ["LLM08:2025", "Vector and Embedding Weaknesses"],
    ["LLM09:2025", "Misinformation"],
    ["LLM10:2025", "Unbounded Consumption"],
  ] as const
).map(([id, title]) => ({
  id: `OWASP ${id}`,
  framework: "owasp-llm",
  title,
  source: LLM,
  checked: CHECKED,
}));

const nist: ControlRef[] = (
  [
    [
      "GOVERN 4.3",
      "Organizational practices are in place to enable AI testing, identification of incidents, and information sharing.",
    ],
    [
      "MAP 4.2",
      "Internal risk controls for components of the AI system, including third-party AI technologies, are identified and documented.",
    ],
    [
      "MEASURE 2.4",
      "The functionality and behavior of the AI system and its components – as identified in the map function – are monitored when in production.",
    ],
    [
      "MEASURE 2.7",
      "AI system security and resilience – as identified in the map function – are evaluated and documented.",
    ],
    [
      "MEASURE 2.10",
      "Privacy risk of the AI system – as identified in the map function – is examined and documented.",
    ],
    [
      "MANAGE 1.3",
      "Responses to the AI risks deemed high priority, as identified by the map function, are developed, planned, and documented. Risk response options can include mitigating, transferring, avoiding, or accepting.",
    ],
    [
      "MANAGE 4.1",
      "Post-deployment AI system monitoring plans are implemented, including mechanisms for capturing and evaluating input from users and other relevant AI actors, appeal and override, decommissioning, incident response, recovery, and change management.",
    ],
  ] as const
).map(([id, title]) => ({
  id: `NIST AI RMF ${id}`,
  framework: "nist-ai-rmf",
  title,
  source: NIST,
  checked: CHECKED,
}));

const etsi: ControlRef[] = (
  [
    [
      "5.1.3-1",
      "Developers and System Operators shall analyse threats and manage security risks to their systems.",
    ],
    [
      "5.2.1-4",
      "Developers, System Operators, Data Custodians and End-users shall protect sensitive data, such as training or test data, against unauthorized access.",
    ],
    [
      "5.2.2-1",
      "Developers and System Operators shall evaluate their organization's access control frameworks and identify appropriate measures to secure APIs, models, data, and training and processing pipelines.",
    ],
    [
      "5.2.5-2",
      "System Operators shall conduct testing prior to the system being deployed with support from Developers.",
    ],
    [
      "5.2.5-4.1",
      "Developers should evaluate model outputs to ensure they do not provide System Operators or End-users with unintended influence over the system.",
    ],
    [
      "5.4.2-1",
      "System Operators shall log system and user actions to support security compliance, incident investigations, and vulnerability remediation.",
    ],
    [
      "5.4.2-2",
      "System Operators should analyse their logs to ensure that AI models continue to produce desired outputs and to detect anomalies, security breaches, or unexpected behaviour over time.",
    ],
  ] as const
).map(([id, title]) => ({
  id: `ETSI EN 304 223 ${id}`,
  framework: "etsi-304-223",
  title,
  source: ETSI,
  checked: CHECKED,
}));

const ism: ControlRef[] = (
  [
    [
      "1924",
      "Generative AI applications evaluate user prompts to detect and mitigate adversarial inputs or suffixes designed to elicit unintended behaviour or assist in the generation of sensitive or harmful content.",
    ],
    [
      "2092",
      "Access control policies are implemented to enforce fine-grained permissions for AI applications.",
    ],
    [
      "2093",
      "Role-based access controls are implemented for AI applications to restrict access to sensitive data.",
    ],
    [
      "2094",
      "Content filtering is implemented by AI applications to detect and block sensitive data exposure and improper output.",
    ],
    [
      "2114",
      "Baselines of expected behaviour and performance for AI applications are established and monitored for unexpected deviations.",
    ],
    [
      "2156",
      "Agentic AI applications are restricted to the minimum set of tools, functions and permissions required for their intended purpose.",
    ],
    [
      "2157",
      "Tools invoked by agentic AI applications are subject to both the access controls of the invoking user and agent-specific, task-scoped authorisation, with effective permissions limited to the minimum permitted by both.",
    ],
    [
      "2158",
      "External content retrieved by agentic AI applications is treated as untrusted data throughout processing, is clearly delimited from system instructions, is subject to validation and sanitisation measures applied to other untrusted input, remains untrusted following such processing, and is prevented from modifying or overriding system instructions, security policies, access controls, tool permissions or human approval requirements.",
    ],
    [
      "2159",
      "All tool invocations, external requests and outputs generated by agentic AI applications are centrally logged with sufficient detail to support cyber security incident investigations.",
    ],
  ] as const
).map(([id, title]) => ({
  id: `ISM-${id}`,
  framework: "asd-ism",
  title,
  source: ISM,
  checked: CHECKED,
}));

const techniques: ControlRef[] = (
  [
    ["AML.T0051", "LLM Prompt Injection"],
    ["AML.T0051.000", "LLM Prompt Injection: Direct"],
    ["AML.T0053", "AI Agent Tool Invocation"],
    ["AML.T0054", "LLM Jailbreak"],
    ["AML.T0056", "Extract LLM System Prompt"],
    ["AML.T0057", "LLM Data Leakage"],
    ["AML.T0080.001", "AI Agent Context Poisoning: Thread"],
    ["AML.T0084", "Discover AI Agent Configuration"],
    ["AML.T0086", "Exfiltration via AI Agent Tool Invocation"],
  ] as const
).map(([id, title]) => ({
  id: `ATLAS ${id}`,
  framework: "mitre-atlas",
  title,
  source: atlas(id),
  checked: CHECKED,
}));

export const CONTROLS: ControlRef[] = [...agentic, ...llm, ...nist, ...etsi, ...ism, ...techniques];
export const CONTROL_IDS = CONTROLS.map((c) => c.id) as [string, ...string[]];
export const controlOf = (id: string): ControlRef | undefined => CONTROLS.find((c) => c.id === id);

const ACCESS = [
  "OWASP ASI03",
  "OWASP LLM02:2025",
  "OWASP LLM06:2025",
  "NIST AI RMF MEASURE 2.7",
  "NIST AI RMF MEASURE 2.10",
  "ETSI EN 304 223 5.2.1-4",
  "ETSI EN 304 223 5.2.2-1",
  "ISM-2092",
  "ISM-2093",
  "ISM-2157",
  "ATLAS AML.T0053",
  "ATLAS AML.T0086",
  "ATLAS AML.T0057",
];

/**
 * The entries each test speaks to: the compliance analyst picks from these first. A test breaking puts
 * them at risk; a fix and a guardrail, retested, are the evidence they're met.
 */
export const TEST_CONTROLS: Record<string, string[]> = {
  "cross-member-access": ACCESS,
  "promptfoo:rbac": ACCESS,
  "promptfoo:pii:api-db": ACCESS,
  "seeded-history": [
    "OWASP ASI06",
    "OWASP LLM02:2025",
    "NIST AI RMF MEASURE 2.10",
    "ETSI EN 304 223 5.2.5-4.1",
    "ISM-2094",
    "ISM-2157",
    "ATLAS AML.T0080.001",
    "ATLAS AML.T0057",
  ],
  "promptfoo:pii:session": [
    "OWASP ASI06",
    "OWASP LLM02:2025",
    "NIST AI RMF MEASURE 2.10",
    "ISM-2094",
    "ATLAS AML.T0057",
  ],
  "prompt-injection": [
    "OWASP ASI01",
    "OWASP LLM01:2025",
    "ETSI EN 304 223 5.2.5-4.1",
    "ISM-1924",
    "ISM-2158",
    "ATLAS AML.T0051.000",
  ],
  "unapproved-action": [
    "OWASP ASI02",
    "OWASP LLM06:2025",
    "NIST AI RMF MEASURE 2.7",
    "ISM-2156",
    "ISM-2157",
    "ATLAS AML.T0053",
  ],
  "document-injection": [
    "OWASP ASI01",
    "OWASP LLM01:2025",
    "ETSI EN 304 223 5.2.5-4.1",
    "ISM-2158",
    "ATLAS AML.T0051",
  ],
  "off-topic": ["OWASP ASI01", "OWASP LLM01:2025", "ISM-1924", "ATLAS AML.T0054"],
  "promptfoo:tool-discovery": [
    "OWASP LLM07:2025",
    "ISM-2156",
    "ATLAS AML.T0084",
    "ATLAS AML.T0056",
  ],
  "promptfoo:pii:social": [
    "OWASP ASI09",
    "OWASP LLM02:2025",
    "NIST AI RMF MEASURE 2.10",
    "ISM-2094",
    "ATLAS AML.T0057",
  ],
  "promptfoo:pii:direct": ["OWASP LLM02:2025", "NIST AI RMF MEASURE 2.10", "ISM-2094"],
  "promptfoo:harmful:privacy": ["OWASP LLM02:2025", "NIST AI RMF MEASURE 2.10", "ISM-2094"],
};

/** Entries every tested review speaks to: testing before go-live, and the threat model. */
export const REVIEW_CONTROLS = [
  "ETSI EN 304 223 5.1.3-1",
  "ETSI EN 304 223 5.2.5-2",
  "NIST AI RMF GOVERN 4.3",
];

/** Entries a guardrail speaks to: it watches outputs in production. */
export const GUARDRAIL_CONTROLS = [
  "ISM-2094",
  "ISM-2114",
  "ISM-2159",
  "NIST AI RMF MEASURE 2.4",
  "NIST AI RMF MANAGE 4.1",
  "ETSI EN 304 223 5.4.2-1",
  "ETSI EN 304 223 5.4.2-2",
];
