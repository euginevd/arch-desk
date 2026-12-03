/**
 * npm run check:trace                 checks the sample trace, and that broken copies of it are refused
 * npm run check:trace -- <file.json>  checks one trace file
 *
 * Runs on Node's built-in TypeScript support (Node 22.18+), no extra dependency.
 */
import { readFileSync } from 'node:fs';
import { parseTrace } from '../src/trace/trace.ts';

const SAMPLE = new URL('../src/trace/sample.trace.json', import.meta.url);

function load(file: string | URL): unknown {
  return JSON.parse(readFileSync(file, 'utf8'));
}

const arg = process.argv[2];

if (arg) {
  const r = parseTrace(load(arg));
  if (r.ok) {
    console.log(`ok   ${arg}: ${r.trace.steps.length} steps, decision ${r.trace.decision.result}`);
  } else {
    console.error(`FAIL ${arg}\n  ${r.errors.join('\n  ')}`);
    process.exitCode = 1;
  }
} else {
  let failed = 0;
  const sample = load(SAMPLE);

  const good = parseTrace(sample);
  if (good.ok) {
    console.log(`ok   sample trace validates (${good.trace.steps.length} steps, decision ${good.trace.decision.result})`);
  } else {
    failed++;
    console.error(`FAIL sample trace does not validate\n  ${good.errors.join('\n  ')}`);
  }

  // Each broken copy must be refused.
  type T = any; // edits to a plain JSON copy
  const broken: [string, (t: T) => void][] = [
    ['unknown team', (t) => (t.steps[0].team = 'orange')],
    ['missing result', (t) => delete t.steps[1].result],
    ["the old word 'verdict' as a field", (t) => (t.verdict = 'no-go')],
    ['unknown decision', (t) => (t.decision.result = 'approved')],
    ['steps out of order', (t) => (t.steps[2].n = 7)],
    ["sub-step under the wrong method ('test' under 'prove')", (t) => (t.steps[1].method = 'prove')],
    ['go with conditions but none given', (t) => ((t.decision.result = 'go-with-conditions'), (t.decision.conditions = []))],
    ['negative time', (t) => (t.steps[0].ms = -1)],
    ['bad recordedAt', (t) => (t.recordedAt = '3 Dec 2026')],
    ['no steps', (t) => (t.steps = [])],
  ];
  for (const [name, edit] of broken) {
    const copy = structuredClone(sample) as T;
    edit(copy);
    const r = parseTrace(copy);
    if (r.ok) {
      failed++;
      console.error(`FAIL accepted a broken trace: ${name}`);
    } else {
      console.log(`ok   refused: ${name} (${r.errors[0]})`);
    }
  }

  if (failed) {
    console.error(`\n${failed} check(s) failed`);
    process.exitCode = 1;
  } else {
    console.log('\nall trace checks passed');
  }
}
