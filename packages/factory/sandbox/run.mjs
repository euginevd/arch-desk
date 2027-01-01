// Brings in each test file it's named. Node runs the tests in them once they've all loaded.
const files = process.argv.slice(2);
Reflect.deleteProperty(globalThis, "process");
for (const file of files) await import(file);
