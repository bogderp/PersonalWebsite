import type { Formation } from "../types";
import { mulberry, type Rand } from "../rand";
import { MODE, Writer } from "../writer";
import { pageDust } from "./dust";
import { draw, kit, kit3, plane, type Prim } from "./kit";

// Referral chain across the top, applicant pipeline bottom left, locked candidate record bottom right.
function recruiting(w: Writer, r: Rand, n: number) {
  const out: Prim[] = [];
  const k3 = kit3(w, r, out);
  const TY = 1.95;
  const top = kit(w, r, plane(0, TY, 0), out);
  // Four people, head and shoulders; the link they pass is a flow from hand to hand.
  const xs = [-3.0, -1.6, -0.2, 1.2];
  xs.forEach((x, i) => {
    const hue = 0.1 + i * 0.22;
    top.disc(x, 0.42, 0.2, hue, 0.5, 5, MODE.SHIMMER);
    top.arc(x, 0.42, 0.28, 0, 6.283, hue, 0.3, 1.2);
    top.arc(x, -0.38, 0.55, 0.2, Math.PI - 0.2, hue, 0.5, 2.6);
    top.seg(x - 0.52, -0.38, x + 0.52, -0.38, hue, 0.35, 1.4);
    if (i < xs.length - 1) {
      const a = x + 0.5, b = xs[i + 1]! - 0.5;
      top.seg(a, 0.05, b, 0.05, 1, 0.3, 1.4);
      k3.flow([a, TY + 0.05, 0.05], [b, TY + 0.05, 0.05], 0.9, 0.7, 0.2, 0.015);
      top.disc((a + b) / 2, 0.05, 0.07, 1, 0.8, 4, MODE.SHIMMER);
    }
  });
  // The candidate profile the chain reaches.
  const cx = 2.85, cw = 0.78, ch = 1.0;
  top.box(cx - cw, -ch, cx + cw, ch, 0.9, 0.5, 1.6);
  top.disc(cx, 0.5, 0.2, 0.9, 0.5, 5);
  top.arc(cx, -0.12, 0.38, 0.2, Math.PI - 0.2, 0.9, 0.45, 2.4);
  top.text(cx - 0.55, -0.45, 1.1, 0.9, 0.32);
  top.text(cx - 0.55, -0.65, 0.8, 0.9, 0.25);
  top.tick(cx + 0.5, 0.72, 0.1, 1, 0.8, 5);
  k3.flow([1.75, TY + 0.05, 0.05], [cx - cw - 0.02, TY + 0.05, 0.05], 0.9, 0.7, 0.2, 0.015);
  // Applicant pipeline: four stage columns, cards stepping right.
  const PX = -1.75, PY = -1.45;
  const pl = kit(w, r, plane(PX, PY, 0.1), out);
  const cols = [0, 0.95, 1.9, 2.85], cwid = 0.8, H = 2.55;
  const counts = [4, 3, 2, 1];
  cols.forEach((x, c) => {
    const hue = 0.12 + c * 0.25;
    pl.box(x - cwid / 2, -H / 2, x + cwid / 2, H / 2, hue, 0.3, 1.2);
    pl.fill(x - cwid / 2, H / 2 - 0.2, x + cwid / 2, H / 2, hue, 0.3, 1.6);
    for (let k = 0; k < counts[c]!; k++) {
      const y = H / 2 - 0.55 - k * 0.52;
      pl.box(x - 0.33, y - 0.19, x + 0.33, y + 0.19, hue, 0.45, 1.6);
      pl.disc(x - 0.2, y + 0.02, 0.07, hue, 0.55, 5);
      pl.text(x - 0.08, y + 0.04, 0.34, hue, 0.3, 2, 0.04);
      pl.text(x - 0.26, y - 0.1, 0.5, hue, 0.22, 2, 0.04);
    }
  });
  // A card hops forward through the stages.
  const hop = (c: number, y: number) =>
    k3.flow([PX + cols[c]! + 0.33, PY + y, 0.12], [PX + cols[c + 1]! - 0.33, PY + y, 0.12], 1, 0.7, 0.12, 0.012);
  hop(0, 0.72); hop(1, 0.2); hop(2, 0.72);
  // Privacy: a candidate data card behind a shield with a padlock.
  const dx = 2.45, dy = -1.45;
  const dc = kit(w, r, plane(dx, dy, -0.1, -0.12), out);
  dc.box(-0.8, -1.0, 0.8, 1.0, 0.5, 0.4, 1.4);
  dc.disc(-0.45, 0.65, 0.12, 0.5, 0.45, 4);
  dc.text(-0.25, 0.7, 0.8, 0.5, 0.3);
  for (let l = 0; l < 3; l++) dc.text(-0.62, 0.3 - l * 0.22, 1.2 - l * 0.25, 0.5, 0.25);
  const sh = kit(w, r, plane(dx, dy - 0.15, 0.25, -0.12), out);
  const S = 0.62;
  const edge: [number, number][] = [[-S, 0.55], [0, 0.78], [S, 0.55], [S, -0.05], [0, -0.8], [-S, -0.05]];
  edge.forEach((p, i) => { const q = edge[(i + 1) % edge.length]!; sh.seg(p[0], p[1], q[0], q[1], 1, 0.65, 2.6); });
  sh.fill(-S, 0.55, S, -0.05, 1, 0.1, 0.5);
  sh.box(-0.2, -0.22, 0.2, 0.1, 1, 0.8, 3);
  sh.fill(-0.2, -0.22, 0.2, 0.1, 1, 0.3, 1.4);
  sh.arc(0, 0.1, 0.14, 0, Math.PI, 1, 0.8, 4);
  sh.seg(-0.14, 0.1, -0.14, 0.02, 1, 0.8, 3);
  sh.seg(0.14, 0.1, 0.14, 0.02, 1, 0.8, 3);
  sh.disc(0, -0.07, 0.035, 0, 0.9, 4, MODE.SHIMMER);
  k3.blob([dx, dy + 0.1, 0.3], 0.05, 1, 0.7, 0.003, MODE.SHIMMER);
  draw(w, r, out, n);
}

export function recruitingBuild(n: number): Formation {
  const r = mulberry(31);
  const w = new Writer(n);
  recruiting(w, r, n - Math.floor(n * 0.06));
  pageDust(w, r, n - w.i);
  return w.finish();
}
