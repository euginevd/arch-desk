// Browser-side desk definitions: what each desk asks for, and how the inputs become the
// run request the agent receives. The agent-side tools live in src/desks/.

export type DeskId = 'cloud' | 'arch' | 'partner';

export type Choice = { value: string; label: string; hint?: string };
export type Field =
  | { kind: 'chips'; name: string; label: string; options: Choice[]; multi: boolean; initial: string[] }
  | { kind: 'cards'; name: string; label: string; options: Choice[]; initial: string }
  | { kind: 'text'; name: string; label: string; placeholder: string; showWhen?: { field: string; value: string } };

export type DeskDef = {
  id: DeskId;
  name: string;
  job: string;
  blurb: string;
  runLabel: string;
  boardTitle: string;
  fields: Field[];
  prompt: (v: Record<string, string[]>) => string;
};

const one = (v: Record<string, string[]>, k: string) => v[k]?.[0] ?? '';

export const desks: DeskDef[] = [
  {
    id: 'cloud',
    name: 'cloud-desk',
    job: 'Scan an AWS account',
    blurb: 'The agent checks a demo AWS account service by service, ranks what it finds, drafts Terraform fixes and scores the posture before and after.',
    runLabel: 'Run scan',
    boardTitle: 'Findings as they come in',
    fields: [
      { kind: 'cards', name: 'account', label: 'Account', initial: 'acme-prod', options: [
        { value: 'acme-prod', label: 'acme-prod (demo)', hint: 'Customer portal with an AI support agent on Bedrock · ap-southeast-2' },
      ] },
      { kind: 'chips', name: 'scope', label: 'Scope', multi: true, initial: ['s3', 'iam', 'network', 'logging', 'database', 'ai'], options: [
        { value: 's3', label: 'S3' }, { value: 'iam', label: 'IAM' }, { value: 'network', label: 'Network' },
        { value: 'logging', label: 'Logging' }, { value: 'database', label: 'Databases' }, { value: 'ai', label: 'AI (Bedrock)' },
      ] },
    ],
    prompt: (v) => `Scan the demo AWS account ${one(v, 'account')}. Services in scope: ${(v.scope ?? []).join(', ') || 'all'}.`,
  },
  {
    id: 'arch',
    name: 'arch-desk',
    job: 'Review a design',
    blurb: 'The agent reviews an architecture component by component, maps the gaps to OWASP LLM Top 10, Essential Eight and the ISM, and proposes design fixes.',
    runLabel: 'Run review',
    boardTitle: 'Components inspected',
    fields: [
      { kind: 'cards', name: 'design', label: 'Design', initial: 'rag-assistant', options: [
        { value: 'rag-assistant', label: 'Customer support RAG assistant', hint: 'Public chat on Bedrock with a vector store of internal documents' },
        { value: 'agent-workflow', label: 'Internal ops agent with tool access', hint: 'Slack agent that queries logs, opens tickets and runs fix scripts' },
        { value: 'own', label: 'Describe your own', hint: "Don't include anything confidential" },
      ] },
      { kind: 'text', name: 'description', label: 'Your design', placeholder: 'Components, how they connect, where data and the model sit…', showWhen: { field: 'design', value: 'own' } },
    ],
    prompt: (v) => one(v, 'design') === 'own'
      ? `Review this design (described by the visitor, no sample to load):\n${one(v, 'description')}`
      : `Review the sample architecture with id "${one(v, 'design')}".`,
  },
  {
    id: 'partner',
    name: 'partner-desk',
    job: 'Readiness check',
    blurb: 'Five quick answers. The agent scores your readiness, picks the engagement that fits and drafts a 90-day roadmap.',
    runLabel: 'Run check',
    boardTitle: 'Readiness by area',
    fields: [
      { kind: 'chips', name: 'ai', label: 'Where is AI today?', multi: false, initial: ['pilot'], options: [
        { value: 'production', label: 'In production' }, { value: 'pilot', label: 'Pilot' }, { value: 'exploring', label: 'Exploring' },
      ] },
      { kind: 'chips', name: 'cloud', label: 'Cloud', multi: false, initial: ['aws'], options: [
        { value: 'aws', label: 'AWS' }, { value: 'multi-cloud', label: 'Multi-cloud' }, { value: 'mostly-on-prem', label: 'Mostly on-prem' },
      ] },
      { kind: 'chips', name: 'team', label: 'Security people in-house', multi: false, initial: ['one-or-two'], options: [
        { value: 'none', label: 'None' }, { value: 'one-or-two', label: 'One or two' }, { value: 'security-team', label: 'A team' },
      ] },
      { kind: 'chips', name: 'pressure', label: "What's pushing on security now?", multi: false, initial: ['customer-review'], options: [
        { value: 'customer-review', label: 'Enterprise customer review' }, { value: 'compliance', label: 'Compliance' }, { value: 'none', label: 'Nothing yet' },
      ] },
      { kind: 'chips', name: 'help', label: 'Help you want', multi: false, initial: ['build'], options: [
        { value: 'advice', label: 'Advice' }, { value: 'build', label: 'Hands-on fixes' }, { value: 'ongoing', label: 'Ongoing' },
      ] },
    ],
    prompt: (v) => `Run a readiness check with these answers: ai=${one(v, 'ai')}, cloud=${one(v, 'cloud')}, team=${one(v, 'team')}, pressure=${one(v, 'pressure')}, help=${one(v, 'help')}.`,
  },
];

/** Human labels for tool names in the trace. */
export const toolLabels: Record<string, string> = {
  describe_account: 'Describe account',
  check_service: 'Check service',
  draft_fix: 'Draft fix',
  score_posture: 'Score posture',
  load_architecture: 'Load architecture',
  inspect_component: 'Inspect component',
  lookup_framework: 'Look up framework',
  score_readiness: 'Score readiness',
  match_engagement: 'Match engagement',
  publish_report: 'Publish report',
};
