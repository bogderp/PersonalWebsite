export function whenIdle(
  win: {
    requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => unknown;
    setTimeout: (cb: () => void, ms: number) => unknown;
  },
  fn: () => void,
): void {
  if (win.requestIdleCallback) win.requestIdleCallback(fn, { timeout: 2000 });
  else win.setTimeout(fn, 200);
}

// A rejected import is dropped so a later start can retry it.
export function memoLoader<K extends string, V>(fns: Record<K, () => Promise<V>>): (k: K) => Promise<V> {
  const loading = new Map<K, Promise<V>>();
  return (k) => {
    const hit = loading.get(k);
    if (hit) return hit;
    const p = fns[k]();
    loading.set(k, p);
    p.catch(() => loading.delete(k));
    return p;
  };
}
