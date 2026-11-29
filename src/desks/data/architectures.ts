// Sample architectures for arch-desk. Made up for the demo.

export type Component = { id: string; name: string; kind: string; config: string[] };
export type Architecture = { id: string; name: string; summary: string; components: Component[]; flows: string[] };

export const architectures: Architecture[] = [
  {
    id: 'rag-assistant',
    name: 'Customer support RAG assistant',
    summary: 'A public chat assistant that answers from internal documents using Bedrock and a vector store.',
    components: [
      { id: 'edge', name: 'API Gateway', kind: 'edge', config: ['Public REST API', 'API key auth only', 'No WAF', 'No per-client throttling'] },
      { id: 'orchestrator', name: 'Orchestrator Lambda', kind: 'compute', config: ['Role allows s3:* and bedrock:* on *', 'System prompt in environment variable', 'No input length limit'] },
      { id: 'model', name: 'Bedrock model', kind: 'ai', config: ['No guardrail', 'Invocation logging off'] },
      { id: 'vectors', name: 'OpenSearch Serverless', kind: 'data', config: ['Network policy allows public access', 'All documents in one index, no tenant filter'] },
      { id: 'docs', name: 'Documents bucket', kind: 'data', config: ['Mix of public FAQs and internal runbooks', 'SSE-S3 encryption'] },
      { id: 'logs', name: 'CloudWatch Logs', kind: 'ops', config: ['7-day retention', 'Full prompts and answers logged in plain text'] },
    ],
    flows: ['user → edge → orchestrator', 'orchestrator → vectors (retrieve)', 'orchestrator → model (generate)', 'docs → vectors (nightly ingest)', 'orchestrator → logs'],
  },
  {
    id: 'agent-workflow',
    name: 'Internal ops agent with tool access',
    summary: 'An agent staff use in Slack to triage incidents. It can query logs, open tickets and run fix scripts.',
    components: [
      { id: 'slack', name: 'Slack app', kind: 'edge', config: ['Any workspace member can invoke', 'No per-user permission check'] },
      { id: 'runtime', name: 'Agent runtime (ECS)', kind: 'compute', config: ['Task role is admin in the prod account', 'Unrestricted internet egress', 'Secrets in task environment variables'] },
      { id: 'shell', name: 'Run-script tool', kind: 'tool', config: ['Executes any script name the model chooses', 'No human approval step', 'Same role as the runtime'] },
      { id: 'tickets', name: 'Ticketing tool', kind: 'tool', config: ['Scoped API token', 'Create and comment only'] },
      { id: 'model', name: 'Hosted LLM API', kind: 'ai', config: ['Prompts include raw log lines', 'No data classification on what leaves the account'] },
      { id: 'audit', name: 'Audit trail', kind: 'ops', config: ['Tool calls not logged', 'No record of who asked for what'] },
    ],
    flows: ['user → slack → runtime', 'runtime → model', 'runtime → shell (prod)', 'runtime → tickets'],
  },
];

/** Framework areas arch-desk maps gaps to. Names only, no control numbers. */
export const frameworks = {
  'essential-eight': [
    'Application control', 'Patch applications', 'Configure Microsoft Office macro settings', 'User application hardening',
    'Restrict administrative privileges', 'Patch operating systems', 'Multi-factor authentication', 'Regular backups',
  ],
  ism: [
    'Guidelines for System Hardening', 'Guidelines for System Management', 'Guidelines for System Monitoring',
    'Guidelines for Software Development', 'Guidelines for Database Systems', 'Guidelines for Networking',
    'Guidelines for Cryptography', 'Guidelines for Gateways', 'Guidelines for Data Transfers',
  ],
  'owasp-llm': [
    'Prompt injection', 'Sensitive information disclosure', 'Excessive agency', 'System prompt leakage',
    'Vector and embedding weaknesses', 'Unbounded consumption', 'Improper output handling',
  ],
};
