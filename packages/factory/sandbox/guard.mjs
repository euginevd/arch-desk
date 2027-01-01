import { registerHooks } from "node:module";

// Loaded before an app's tests. Node's own permission flags already stop it writing files, starting
// programs or reading outside its folder. This takes away the network and every other way out.

const ALLOWED = new Set([
  "node:assert",
  "node:assert/strict",
  "node:crypto",
  "node:test",
  "node:util",
]);
const RUNNER = new URL("./run.mjs", import.meta.url).href;
registerHooks({
  resolve(name, context, next) {
    if (/^\.{1,2}\//.test(name) || ALLOWED.has(name)) return next(name, context);
    // Node starts the runner, and the runner brings the test files in by their full address.
    const from = context.parentURL;
    if (name.startsWith("file:") && (!from || from === RUNNER)) {
      return next(name, context);
    }
    throw new Error(`The app can't use ${name}.`);
  },
});
for (const name of ["fetch", "WebSocket", "EventSource", "XMLHttpRequest", "navigator"]) {
  Reflect.deleteProperty(globalThis, name);
}
