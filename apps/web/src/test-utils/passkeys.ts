import { vi } from "vitest";
import type { Passkey } from "../api";
import { someone } from "./open";

/** The API's passkey calls, faked: one passkey, adding works, removing the last is refused. */
export function fakePasskeys() {
  let list: Passkey[] = [
    {
      id: "pk-1",
      label: "Mac, added 2026-12-05",
      synced: true,
      addedAt: "2026-12-05T01:00:00Z",
      lastUsedAt: "2026-12-05T02:00:00Z",
    },
  ];
  return {
    signInOptions: () => Promise.resolve({ workLogin: false }),
    passkeySignIn: vi.fn(),
    enrolment: vi.fn(),
    addPasskey: vi.fn(() => {
      list = [
        ...list,
        {
          id: `pk-${String(list.length + 1)}`,
          label: "Phone",
          synced: false,
          addedAt: "2026-12-05T03:00:00Z",
          lastUsedAt: null,
        },
      ];
      return Promise.resolve(someone("named_architect"));
    }),
    passkeys: vi.fn(() => Promise.resolve([...list])),
    passkeyLink: vi.fn(() => Promise.resolve("t".repeat(43))),
    removePasskey: vi.fn((id: string) => {
      list = list.filter((k) => k.id !== id);
      return Promise.resolve([...list]);
    }),
  };
}
