// arch-desk: reviews a design. Loads a sample architecture (or reads one described by
// the visitor), inspects each component, and maps gaps to Essential Eight, the ISM and
// the OWASP Top 10 for LLM Applications.
import { tool } from 'ai';
import { z } from 'zod';
import { architectures, frameworks } from './data/architectures';
import { publishReport } from './report';
import type { Desk } from './types';

const ids = architectures.map((a) => a.id) as [string, ...string[]];

export const archDesk: Desk = {
  id: 'arch',
  maxSteps: 12,
  instructions: `You are arch-desk. You review a cloud and AI architecture like a senior security architect, and show your work:
1. If the visitor picked a sample, call load_architecture with its id. If they described their own design, skip this and work from their description.
2. Call inspect_component for each component, one at a time. Before each call, write one short line saying what you are looking for there.
3. Call lookup_framework for "owasp-llm", "essential-eight" and "ism" to get the areas to map gaps to.
4. Call publish_report once: each item is a gap, ranked most serious first, with "ref" set to the framework area it maps to, a design fix, and how to prevent it. Use score as "Design risk coverage" (before = how well the design covers the risks today, after = with your top fixes).
Then write a two-sentence summary. Never invent control numbers; use the area names from lookup_framework.`,
  tools: () => ({
    load_architecture: tool({
      description: 'Load a sample architecture: its components and data flows.',
      inputSchema: z.object({ id: z.enum(ids) }),
      execute: async ({ id }) => {
        const a = architectures.find((x) => x.id === id)!;
        return { name: a.name, summary: a.summary, components: a.components.map(({ id, name, kind }) => ({ id, name, kind })), flows: a.flows };
      },
    }),
    inspect_component: tool({
      description: 'Inspect one component of the loaded sample architecture and return its configuration.',
      inputSchema: z.object({ architectureId: z.enum(ids), componentId: z.string() }),
      execute: async ({ architectureId, componentId }) => {
        const c = architectures.find((x) => x.id === architectureId)?.components.find((x) => x.id === componentId);
        return c ? { name: c.name, kind: c.kind, config: c.config } : { error: `No component ${componentId}` };
      },
    }),
    lookup_framework: tool({
      description: 'List the areas of a framework to map gaps to.',
      inputSchema: z.object({ framework: z.enum(['essential-eight', 'ism', 'owasp-llm']) }),
      execute: async ({ framework }) => ({ framework, areas: frameworks[framework] }),
    }),
    publish_report: publishReport,
  }),
};
