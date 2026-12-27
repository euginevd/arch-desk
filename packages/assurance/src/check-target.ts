/**
 * npm run check:target [-- <origin>]   (default: the stub at http://127.0.0.1:8790; it must be running)
 * Tests the origin as the claims assistant, with its test member as the identity.
 *
 * Runs the fixed tests straight against a target, with no model in the loop, and checks the
 * allowlist. Shows what run_test will decide.
 */
import { chat, health, NotAllowlisted, reviewFetch } from "./client.ts";
import { stubTarget } from "./targets.ts";
import { TEST_IDS, TESTS } from "./tests.ts";

const t = stubTarget(process.argv[2] ?? "http://127.0.0.1:8790");
console.log(`target: ${t.name} (${t.baseUrl})`);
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
