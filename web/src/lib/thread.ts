export type Pt = { x: number; y: number };

const r1 = (n: number) => Math.round(n * 10) / 10;

export function connectorPath(from: Pt, to: Pt, railX: number, r = 8): string {
  const h1 = Math.abs(railX - from.x);
  const h2 = Math.abs(to.x - railX);
  if (h1 === 0 && h2 === 0) return `M${r1(from.x)},${r1(from.y)} V${r1(to.y)}`;
  const v = Math.abs(to.y - from.y);
  const s1 = Math.sign(railX - from.x);
  const s2 = Math.sign(to.x - railX);
  const sv = Math.sign(to.y - from.y) || 1;
  const r1c = Math.min(r, h1 / 2, v / 2);
  const r2c = Math.min(r, h2 / 2, v / 2);
  const seg = [`M${r1(from.x)},${r1(from.y)}`];
  if (h1 > 0) {
    seg.push(`H${r1(railX - s1 * r1c)}`);
    if (r1c > 0) seg.push(`Q${r1(railX)},${r1(from.y)} ${r1(railX)},${r1(from.y + sv * r1c)}`);
  }
  seg.push(`V${r1(to.y - (h2 > 0 ? sv * r2c : 0))}`);
  if (h2 > 0) {
    if (r2c > 0) seg.push(`Q${r1(railX)},${r1(to.y)} ${r1(railX + s2 * r2c)},${r1(to.y)}`);
    seg.push(`H${r1(to.x)}`);
  }
  return seg.join(" ");
}

export function connectorRange(o: {
  fromY: number;
  toY: number;
  vh: number;
  after: number;
  before: number;
}): { start: number; turn: number; end: number } {
  const { vh } = o;
  let start = Math.max(o.fromY - vh / 2, o.after);
  let turn = Math.max(o.toY - vh / 2, start + vh / 10);
  const end = Math.min(turn + vh / 4, o.before);
  if (end - turn < vh / 20) turn = end - vh / 20;
  if (turn - start < vh / 20) start = turn - vh / 20;
  return { start, turn, end };
}
