// The same store as store.js, kept in memory. Tests use it.

const copy = (value) => (value === undefined ? undefined : structuredClone(value));

export function memoryStore() {
  const kinds = new Map();
  const of = (kind) => {
    if (!kinds.has(kind)) kinds.set(kind, new Map());
    return kinds.get(kind);
  };
  return {
    get: async (kind, id) => copy(of(kind).get(id)),
    list: async (kind) => [...of(kind)].map(([id, value]) => ({ id, value: copy(value) })),
    insert: async (kind, id, value) => {
      if (of(kind).has(id)) return false;
      of(kind).set(id, copy(value));
      return true;
    },
    put: async (kind, id, value) => void of(kind).set(id, copy(value)),
    remove: async (kind, id) => of(kind).delete(id),
  };
}
