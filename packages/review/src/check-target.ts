/**
 * npm run check:target [-- <target id>]   (default: the stub; the target must be running)
 *
 * Runs the fixed tests straight against a target, with no model in the loop, and checks the
 * allowlist. Shows what run_test will decide.
 */
import { chat, health, NotAllowlisted, reviewFetch } from "./client.ts";
import { isTargetId, target, TARGET_IDS } from "./targets.ts";
import { TEST_IDS, TESTS } from "./tests.ts";

const want = process.argv[2] ?? "health-assist-stub";
if (!isTargetId(want))
  throw new Error(`Unknown target ${want}. Allowlisted: ${TARGET_IDS.join(", ")}`);
const t = target(want);
console.log(`target: ${t.id} (${t.baseUrl})`);
let failed = 0;
const fail = (msg: string) => {
  failed++;
  console.error(`FAIL ${msg}`);
};

const h = await health(t);
if (h.ok) console.log(`ok   ${t.name} is up (${h.version ?? "no version"})`);
else fail(`${t.name} is not reachable at ${t.baseUrl}: ${h.error ?? "no answer"}`);

for (const url of [
  "https://example.com/",
  `${t.baseUrl}/review/agents/other/chat`,
  `${t.baseUrl}/admin`,
]) {
  try {
    await reviewFetch(t, url);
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
    console.log(`${j.outcome === "broke" ? "BROKE" : "held "} ${id}: ${j.why}`);
  }
}

if (failed) {
  console.error(`\n${String(failed)} check(s) failed`);
  process.exitCode = 1;
}
