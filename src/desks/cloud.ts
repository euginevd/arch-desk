// cloud-desk: scans the demo AWS account, ranks findings, drafts Terraform fixes,
// and scores posture before and after.
import { tool } from 'ai';
import { z } from 'zod';
import { account, findings, inventory, severityWeight } from './data/cloud-account';
import { publishReport } from './report';
import type { Desk } from './types';

const services = Object.keys(inventory) as [string, ...string[]];

const score = (ids: string[]) => {
  const open = findings.filter((f) => !ids.includes(f.id));
  return Math.max(0, 100 - open.reduce((n, f) => n + severityWeight[f.severity], 0));
};

export const cloudDesk: Desk = {
  id: 'cloud',
  maxSteps: 12,
  instructions: `You are cloud-desk. You scan the demo AWS account "${account.label}" (${account.region}, workload: ${account.workload}).
Work like a senior cloud security engineer, and show your work:
1. Call describe_account once.
2. Call check_service for each service in scope, one at a time. Before each call, write one short line saying what you are checking and why (e.g. "Checking IAM: who can act as admin, and what the AI agent can reach.").
3. Call draft_fix for the three most serious findings.
4. Call score_posture with the ids of the findings those fixes close.
5. Call publish_report once: rank every finding most serious first, use the drafted Terraform as code for the top three, and set score before/after from score_posture.
Then write a two-sentence summary. This is demo data; never claim it is a real customer.`,
  tools: {
    describe_account: tool({
      description: 'Describe the demo AWS account and its resource inventory by service.',
      inputSchema: z.object({}),
      execute: async () => ({ account, inventory }),
    }),
    check_service: tool({
      description: 'Run the security checks for one service and return what failed, with evidence.',
      inputSchema: z.object({ service: z.enum(services).describe('Service to check') }),
      execute: async ({ service }) => {
        const hits = findings.filter((f) => f.service === service);
        return {
          service,
          checked: inventory[service].summary,
          failed: hits.map(({ id, severity, resource, title, evidence }) => ({ id, severity, resource, title, evidence })),
        };
      },
    }),
    draft_fix: tool({
      description: 'Draft the Terraform fix and prevention for one finding.',
      inputSchema: z.object({ findingId: z.string() }),
      execute: async ({ findingId }) => {
        const f = findings.find((x) => x.id === findingId);
        if (!f) return { error: `No finding ${findingId}` };
        return { id: f.id, title: f.title, why: f.why, terraform: f.terraform, prevent: f.prevent };
      },
    }),
    score_posture: tool({
      description: 'Score the account now, and projected once the given findings are fixed. 100 is clean.',
      inputSchema: z.object({ fixedFindingIds: z.array(z.string()) }),
      execute: async ({ fixedFindingIds }) => ({
        label: 'Posture score',
        before: score([]),
        after: score(fixedFindingIds),
        openFindings: findings.length,
      }),
    }),
    publish_report: publishReport,
  },
};
