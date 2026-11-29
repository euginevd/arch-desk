// publish_report: every desk ends its run by calling this. The desk page draws the
// workspace report (score, ranked items, next steps) from the tool's input, so the
// visual output never depends on parsing free text.
import { tool } from 'ai';
import { z } from 'zod';

export const reportSchema = z.object({
  headline: z.string().describe('One sentence: the overall finding, with its most important number'),
  score: z
    .object({
      label: z.string().describe('What the score measures, e.g. "Posture score" or "Readiness"'),
      before: z.number().min(0).max(100),
      after: z.number().min(0).max(100).describe('Projected score once the top items are done'),
    })
    .describe('Always include: the page draws it as the score ring'),
  items: z
    .array(
      z.object({
        severity: z.enum(['critical', 'high', 'medium', 'low']),
        title: z.string(),
        why: z.string().describe('Why it matters, one or two sentences, in business terms'),
        fix: z.string().describe('What to do, one or two sentences'),
        code: z.string().optional().describe('A short Terraform or config snippet when it helps'),
        prevent: z.string().optional().describe('How to stop it coming back'),
        ref: z.string().optional().describe('Framework reference, e.g. "Essential Eight: Restrict administrative privileges"'),
      }),
    )
    .describe('Ranked, most important first'),
  next: z.array(z.string()).describe('Two to four concrete next steps'),
});

export const publishReport = tool({
  description:
    'Publish the final report to the desk page. Call exactly once, as the last step, after all checks are done.',
  inputSchema: reportSchema,
  execute: async () => ({ published: true }),
});
