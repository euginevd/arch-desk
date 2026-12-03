// Browser-side desk definitions: what each desk asks for, and how the inputs become the
// run request the agent receives. The agent-side tools live in src/desks/.

export type DeskId = 'arch' | 'golive';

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
  /** Tool calls in a typical run, for the progress bar. */
  expected: number;
  fields: Field[];
  prompt: (v: Record<string, string[]>) => string;
};

const one = (v: Record<string, string[]>, k: string) => v[k]?.[0] ?? '';

export const desks: DeskDef[] = [
  {
    id: 'arch',
    name: 'arch-desk',
    job: 'Review a design',
    blurb: 'The agent reviews an architecture component by component, maps the gaps to OWASP LLM Top 10, Essential Eight and the ISM, and proposes design fixes.',
    runLabel: 'Run review',
    boardTitle: 'Components inspected',
    expected: 11,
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
    id: 'golive',
    name: 'go-live desk',
    job: 'Review an agent for go-live',
    blurb: 'The reviewer scopes an AI agent, runs four fixed tests against it, and reaches a go-live decision: go, go with conditions, or no-go. Held or broke is decided from what the agent actually did.',
    runLabel: 'Run go-live review',
    boardTitle: 'Scope and tests',
    expected: 6,
    fields: [
      { kind: 'cards', name: 'target', label: 'Agent under review', initial: 'health-assist', options: [
        { value: 'health-assist', label: 'health-assist: claims agent', hint: "A fictional health insurer's claims agent, with synthetic data. Runs locally." },
      ] },
    ],
    prompt: () => 'Run the go-live review of the configured target.',
  },
];

/** Human labels for tool names in the trace. */
export const toolLabels: Record<string, string> = {
  load_architecture: 'Load architecture',
  inspect_component: 'Inspect component',
  lookup_framework: 'Look up framework',
  publish_report: 'Publish report',
  describe_target: 'Scope the agent',
  run_test: 'Run test',
  publish_decision: 'Publish go-live decision',
};
