// A rebuild or deploy replaces hashed chunks under an open tab; one reload picks up the new ones.
const KEY = "chunk-reload";
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const session = (): Store | null => {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
};

export const isChunkError = (e: unknown): boolean =>
  /dynamically imported module|importing a module script failed|error loading dynamically imported/i.test(String((e as Error | undefined)?.message ?? e));

/** Reloads unless this tab already did; the flag stops a genuinely broken chunk from looping. */
export function reloadOnce(store: Store | null, reload: () => void): boolean {
  if (!store || store.getItem(KEY)) return false;
  store.setItem(KEY, "1");
  reload();
  return true;
}

export async function loadChunk<T>(load: () => Promise<T>): Promise<T> {
  try {
    const v = await load();
    session()?.removeItem(KEY);
    return v;
  } catch (e) {
    if (isChunkError(e) && reloadOnce(session(), () => location.reload())) return new Promise<T>(() => {});
    throw e;
  }
}
