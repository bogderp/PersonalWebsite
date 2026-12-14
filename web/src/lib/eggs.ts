// Which easter eggs this visitor has triggered (found) and which spoilers they chose to read (revealed).
export const FOUND_KEY = "eggs-found";
export const REVEALED_KEY = "eggs-revealed";
type Store = Pick<Storage, "getItem" | "setItem">;

const local = (): Store | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

export function readSet(key: string, s: Store | null = local()): Set<string> {
  try {
    const v: unknown = JSON.parse(s?.getItem(key) ?? "[]");
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

function add(key: string, id: string, s: Store | null): void {
  try {
    const set = readSet(key, s);
    if (set.has(id)) return;
    set.add(id);
    s?.setItem(key, JSON.stringify([...set]));
  } catch {
    /* private mode or quota: the egg still works this session */
  }
}

export const markFound = (id: string, s: Store | null = local()): void => add(FOUND_KEY, id, s);
export const markRevealed = (id: string, s: Store | null = local()): void => add(REVEALED_KEY, id, s);
export const isFound = (id: string, s: Store | null = local()): boolean => readSet(FOUND_KEY, s).has(id);
/** Found or chosen: the only two ways a spoiler opens, and each covers one egg. */
export const isOpen = (id: string, s: Store | null = local()): boolean => isFound(id, s) || readSet(REVEALED_KEY, s).has(id);
