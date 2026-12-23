import lock from "../agents.lock.json" with { type: "json" };

/** Whether this exact agent was released: its name, its version and the fingerprint of its files. */
export function wasReleased(ref: string, sha256: string): boolean {
  const [name = "", version = ""] = ref.split("@");
  const versions: Record<string, string> | undefined = Object.hasOwn(lock, name)
    ? (lock as Record<string, Record<string, string>>)[name]
    : undefined;
  return versions !== undefined && Object.hasOwn(versions, version) && versions[version] === sha256;
}
