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
