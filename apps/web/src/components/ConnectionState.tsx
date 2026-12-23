import "./ConnectionState.css";

/** A green or grey dot, with the words that go with it. The dot is never the only sign. */
export function ConnectionState({ on, says }: { on: boolean; says?: string }) {
  return (
    <span className={on ? "conn-state on" : "conn-state"}>
      {says ?? (on ? "Connected" : "Not connected")}
    </span>
  );
}
