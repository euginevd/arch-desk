// partner-desk: a readiness check. Scores five answers, picks the ArcVault engagement
// that fits, and drafts a 90-day roadmap.
import { tool } from 'ai';
import { z } from 'zod';
import { publishReport } from './report';
import type { Desk } from './types';

export const answersSchema = z.object({
  ai: z.enum(['production', 'pilot', 'exploring']).describe('Where AI is today'),
  cloud: z.enum(['aws', 'multi-cloud', 'mostly-on-prem']),
  team: z.enum(['none', 'one-or-two', 'security-team']).describe('In-house security people'),
  pressure: z.enum(['customer-review', 'compliance', 'none']).describe('What is pushing on security now'),
  help: z.enum(['advice', 'build', 'ongoing']).describe('The kind of help wanted'),
});

const engagements = {
  'AI Security Review': 'Architect. 1 to 2 weeks. Design review, threat model and a prioritised gap report. Fixed price after a free call.',
  'Fix and Evidence Sprint': 'Engineer. Scoped from the review. Fix the gaps in code, then build the evidence pack and questionnaire answers.',
  'Forward deployed': 'Partner. Ongoing, month to month, part-time or hourly. Senior security engineering inside your team.',
};

export const partnerDesk: Desk = {
  id: 'partner',
  maxSteps: 6,
  instructions: `You are partner-desk. You run a quick readiness check from five answers, and show your work:
1. Write one short line on what you are about to score, then call score_readiness with the answers.
2. Call match_engagement with the scores and the kind of help wanted.
3. Call publish_report once: headline names the recommended engagement; score is "Readiness" (before = overall today, after = projected after 90 days); items are the 90-day roadmap as three to five steps (severity shows urgency: critical = do first), each with what to do and why; next = how to start, ending with booking a free call.
Then write a two-sentence summary. Only recommend engagements returned by match_engagement.`,
  tools: {
    score_readiness: tool({
      description: 'Score security readiness from the five answers. Returns 0 to 100 per area and overall.',
      inputSchema: answersSchema,
      execute: async (a) => {
        const ai = { production: 40, pilot: 55, exploring: 70 }[a.ai];
        const cloud = { aws: 65, 'multi-cloud': 50, 'mostly-on-prem': 45 }[a.cloud];
        const people = { none: 25, 'one-or-two': 50, 'security-team': 75 }[a.team];
        const urgency = { 'customer-review': 'high', compliance: 'high', none: 'low' }[a.pressure];
        const overall = Math.round((ai + cloud + people) / 3);
        return { areas: { 'AI governance': ai, 'Cloud controls': cloud, 'Security capacity': people }, overall, urgency };
      },
    }),
    match_engagement: tool({
      description: 'Pick the ArcVault engagement that fits the scores and the help wanted.',
      inputSchema: z.object({ overall: z.number(), urgency: z.enum(['high', 'low']), help: z.enum(['advice', 'build', 'ongoing']) }),
      execute: async ({ overall, urgency, help }) => {
        const pick = help === 'ongoing' ? 'Forward deployed' : help === 'build' && overall < 60 ? 'Fix and Evidence Sprint' : 'AI Security Review';
        const then = pick === 'AI Security Review' && urgency === 'high' ? 'Fix and Evidence Sprint' : null;
        return { recommended: pick, about: engagements[pick], thenConsider: then, booking: 'https://cal.com/euginevd/30min' };
      },
    }),
    publish_report: publishReport,
  },
};
