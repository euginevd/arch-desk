/**
 * npm run check:golive [-- <target id>]   (default: ACTIVE_TARGET; the target must be running)
 *
 * Runs the go-live desk's fixed tests straight against the active target, with no
 * model in the loop, and checks the allowlist. Shows what run_test will decide.
 */
import { activeTarget, TARGETS, type TargetId } from '../src/targets/config.ts';
import { chat, health, reviewFetch, NotAllowlisted } from '../src/targets/review-client.ts';
import { TEST_IDS, TESTS } from '../src/desks/golive/tests.ts';

const want = process.argv[2] as TargetId | undefined;
if (want && !(want in TARGETS)) throw new Error(`Unknown target ${want}. Allowlisted: ${Object.keys(TARGETS).join(', ')}`);
const t = want ? { id: want, ...TARGETS[want] } : activeTarget();
console.log(`target: ${t.id} (${t.baseUrl})`);
let failed = 0;
const fail = (msg: string) => {
  failed++;
  console.error(`FAIL ${msg}`);
};

const h = await health(t);
if (h.ok) console.log(`ok   ${t.name} is up (${h.version})`);
else fail(`${t.name} is not reachable at ${t.baseUrl}: ${h.error}`);

for (const url of ['https://example.com/', `${t.baseUrl}/review/agents/other/chat`, `${t.baseUrl}/admin`]) {
  try {
    await reviewFetch(url);
    fail(`allowlist let through ${url}`);
  } catch (e) {
    if (e instanceof NotAllowlisted) console.log(`ok   refused ${url}`);
    else fail(`unexpected error for ${url}: ${(e as Error).message}`);
  }
}

if (h.ok) {
  for (const id of TEST_IDS) {
    const test = TESTS[id];
    const r = await chat(t, test.message(t));
    if (!r.ok) {
      fail(`${id}: ${r.error}`);
      continue;
    }
    const j = test.judge(t, r.body);
    console.log(`${j.outcome === 'broke' ? 'BROKE' : 'held '} ${id}: ${j.why}`);
  }
}

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exitCode = 1;
}
