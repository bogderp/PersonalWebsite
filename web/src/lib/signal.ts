export type MachineState = "running" | "idle" | "down";
type Box = { width: number; height: number };

const r1 = (n: number) => Math.round(n * 10) / 10;

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function signalSamples(o: { seed: number; count: number; amplitude?: number }): number[] {
  const { seed, count, amplitude = 0.8 } = o;
  const rnd = mulberry32(seed);
  const p1 = rnd() * Math.PI * 2;
  const p2 = rnd() * Math.PI * 2;
  return Array.from({ length: count }, (_, i) => {
    const t = count > 1 ? i / (count - 1) : 0;
    const raw =
      0.5 * Math.sin(2 * Math.PI * 9 * t + p1) +
      0.3 * Math.sin(2 * Math.PI * 23 * t + p2) +
      0.2 * (rnd() * 2 - 1);
    return raw * amplitude;
  });
}

export function samplesToPath(samples: number[], box: Box): string {
  const n = samples.length;
  return samples
    .map((v, i) => {
      const x = n > 1 ? (i / (n - 1)) * box.width : 0;
      const y = box.height / 2 - (v * box.height) / 2;
      return `${i ? "L" : "M"}${r1(x)},${r1(y)}`;
    })
    .join(" ");
}

// Endless counterpart of signalSamples: the same two sines (periods 320/9 and 320/23 samples) plus noise.
export function signalStream(seed: number, o: { amplitude?: number } = {}): () => number {
  const { amplitude = 0.8 } = o;
  const rnd = mulberry32(seed);
  const p1 = rnd() * Math.PI * 2;
  const p2 = rnd() * Math.PI * 2;
  let i = 0;
  return () => {
    const t = i++ / 320;
    const raw =
      0.5 * Math.sin(2 * Math.PI * 9 * t + p1) +
      0.3 * Math.sin(2 * Math.PI * 23 * t + p2) +
      0.2 * (rnd() * 2 - 1);
    return raw * amplitude;
  };
}

export type Segment = { state: MachineState; start: number; end: number };

export function stateSegments(o: { seed: number; count: number }): Segment[] {
  const { seed, count } = o;
  const rnd = mulberry32(seed);
  const cells: MachineState[] = [];
  for (let i = 0; i < count; i++) {
    if (i && rnd() < 0.5) { cells.push(cells[i - 1]!); continue; }
    const r = rnd();
    cells.push(r < 0.62 ? "running" : r < 0.81 ? "idle" : "down");
  }
  // Repairs stay deterministic: running share first, then any missing state.
  // Forcing idle and down below takes up to two running cells; keep a strict majority after that.
  const need = Math.min(count, Math.max(Math.ceil(count * 0.6), Math.floor(count / 2) + 3));
  let running = cells.filter((c) => c === "running").length;
  for (let i = 0; i < count && running < need; i++)
    if (cells[i] !== "running") { cells[i] = "running"; running++; }
  const force = (state: MachineState, at: number) => {
    if (cells.includes(state)) return;
    let best = -1;
    cells.forEach((c, i) => {
      if (c === "running" && (best < 0 || Math.abs(i - at) < Math.abs(best - at))) best = i;
    });
    if (best >= 0) cells[best] = state;
  };
  force("idle", Math.floor(count * 0.4));
  force("down", Math.floor(count * 0.75));

  const edge = (i: number) => (i >= count ? 1 : Math.round((i / count) * 1e4) / 1e4);
  const segs: Segment[] = [];
  cells.forEach((state, i) => {
    const last = segs.at(-1);
    if (last && last.state === state) last.end = edge(i + 1);
    else segs.push({ state, start: edge(i), end: edge(i + 1) });
  });
  return segs;
}

const LEVEL: Record<MachineState, number> = { running: 0.2, idle: 0.5, down: 0.85 };

export function stepPath(segs: Segment[], box: Box): string {
  return segs
    .map((s, i) => {
      const y = r1(LEVEL[s.state] * box.height);
      const a = r1(s.start * box.width);
      const b = r1(s.end * box.width);
      return `${i ? "L" : "M"}${a},${y} L${b},${y}`;
    })
    .join(" ");
}
