export const WINDOW = 60;
const WINDOW_MS = 1000;

// A full window is required so one hitch at load cannot demote the tier. The 1 s cap keeps
// slow devices, whose 60 frames would take seconds, from waiting that long to step down.
export function slowWindow(frameMs: number[], slowMs: number): boolean {
  const recent: number[] = [];
  let span = 0;
  for (let i = frameMs.length - 1; i >= 0 && recent.length < WINDOW && span < WINDOW_MS; i--) {
    recent.push(frameMs[i]!);
    span += frameMs[i]!;
  }
  if (recent.length < WINDOW && span < WINDOW_MS) return false;
  return recent.sort((a, b) => a - b)[recent.length >> 1]! > slowMs;
}
