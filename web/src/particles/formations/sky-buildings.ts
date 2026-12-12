// The skyline data has no building ids; the draw intro needs them, so buildings are read off its top edge.
const BINS = 512;
const STEP = 0.03;
const MIN_W = 3;

export interface SkyBuildings {
  count: number;
  /** Building index for a skyline x in -1..1. */
  of: (x: number) => number;
  /** Shuffled draw order, 0..1, per building. */
  order: Float32Array;
  /** Building top, 0..1 of the skyline height. */
  top: Float32Array;
}

/** Splits the silhouette wherever its top steps by more than STEP (slivers join the building to their left), then
 * merges neighbours into at most `chunks` runs of similar width; ~80 towers one by one drew too slowly (owner). */
export function skyBuildings(sky: Int16Array, rand: () => number, chunks = Infinity): SkyBuildings {
  const bin = (x: number) => Math.min(BINS - 1, Math.max(0, Math.floor(((x + 1) / 2) * BINS)));
  const edge = new Float32Array(BINS);
  for (let j = 0; j + 2 < sky.length; j += 3) {
    const b = bin(sky[j]! / 32767);
    edge[b] = Math.max(edge[b]!, sky[j + 1]! / 32767);
  }
  // A bin no point fell in is sampling noise, not a gap between buildings.
  for (let b = 1; b < BINS; b++) if (edge[b] === 0) edge[b] = edge[b - 1]!;
  const seg = new Int32Array(BINS);
  const width: number[] = [1];
  for (let b = 1; b < BINS; b++) {
    const s = seg[b - 1]!;
    const split = Math.abs(edge[b]! - edge[b - 1]!) > STEP && width[s]! >= MIN_W;
    seg[b] = split ? width.push(1) - 1 : s;
    if (!split) width[s]!++;
  }
  // Cut only at building edges, once the run so far reaches its share of the width.
  const group = new Int32Array(width.length);
  let g = 0, run = 0;
  for (let s = 0; s < width.length; s++) {
    if (run >= ((g + 1) * BINS) / Math.min(chunks, width.length)) g++;
    group[s] = g;
    run += width[s]!;
  }
  for (let b = 0; b < BINS; b++) seg[b] = group[seg[b]!]!;
  const count = g + 1;
  const top = new Float32Array(count);
  for (let b = 0; b < BINS; b++) top[seg[b]!] = Math.max(top[seg[b]!]!, edge[b]!);
  const ids = [...Array(count).keys()];
  for (let i = count - 1; i > 0; i--) {
    const k = Math.floor(rand() * (i + 1));
    [ids[i], ids[k]] = [ids[k]!, ids[i]!];
  }
  const order = new Float32Array(count);
  ids.forEach((s, rank) => (order[s] = count > 1 ? rank / (count - 1) : 0));
  return { count, of: (x) => seg[bin(x)]!, order, top };
}
