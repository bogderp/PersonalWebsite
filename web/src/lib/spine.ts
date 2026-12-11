const NS = "http://www.w3.org/2000/svg";
const R = 28; // corner radius of a jog

export interface SpinePoint {
  x: number;
  y: number;
}

/** Path vertices: down each act's copy edge, then a sideways run just inside the next act, above its first node. */
export function spinePoints(acts: { x: number; top: number; node: number }[]): SpinePoint[] {
  const pts: SpinePoint[] = [];
  acts.forEach((a, i) => {
    if (i === 0) pts.push({ x: a.x, y: a.node });
    else if (a.x === acts[i - 1]!.x) pts.push({ x: a.x, y: a.node });
    else {
      const y = Math.round(Math.min(a.top + (a.node - a.top) * 0.35, a.node - 64));
      pts.push({ x: acts[i - 1]!.x, y }, { x: a.x, y }, { x: a.x, y: a.node });
    }
  });
  return pts;
}

/** SVG path through the points, rounding each corner. */
export function spinePath(pts: SpinePoint[]): string {
  let d = `M${pts[0]!.x},${pts[0]!.y}`;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i]!;
    const n = pts[i + 1];
    const prev = pts[i - 1]!;
    if (!n || (p.x === prev.x && p.x === n.x) || (p.y === prev.y && p.y === n.y)) {
      d += ` L${p.x},${p.y}`;
      continue;
    }
    const r = Math.min(R, Math.hypot(p.x - prev.x, p.y - prev.y) / 2, Math.hypot(n.x - p.x, n.y - p.y) / 2);
    const ux = Math.sign(p.x - prev.x), uy = Math.sign(p.y - prev.y);
    const vx = Math.sign(n.x - p.x), vy = Math.sign(n.y - p.y);
    d += ` L${p.x - ux * r},${p.y - uy * r} Q${p.x},${p.y} ${p.x + vx * r},${p.y + vy * r}`;
  }
  return d;
}

/** Length along the polyline to the first point at depth `y`; vertical runs advance, sideways runs are crossed whole. */
export function lengthAt(pts: SpinePoint[], y: number): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!;
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (b.y <= y) len += seg;
    else {
      if (b.y > a.y) len += Math.max(0, y - a.y);
      break;
    }
  }
  return len;
}

const total = (pts: SpinePoint[]) => lengthAt(pts, Infinity);
const DRAW_S = 0.6;

export interface SpineDraw {
  done: () => void;
  signal: AbortSignal;
  handled: boolean;
}

/** Draws the story's spine into `svg` and fills it in act colours as the reader scrolls. */
export function mountSpine(story: HTMLElement, svg: SVGSVGElement) {
  const base = svg.querySelector<SVGPathElement>(".spine-base")!;
  const fill = svg.querySelector<SVGPathElement>(".spine-fill")!;
  const grad = svg.querySelector<SVGLinearGradientElement>("linearGradient")!;
  const nodes = svg.querySelector<SVGGElement>(".spine-nodes")!;
  let pts: SpinePoint[] = [];
  let ys: number[] = [];
  let len = 1;
  let raf = 0;
  let draw: { t0: number; detail: SpineDraw } | null = null;

  const build = () => {
    if (getComputedStyle(svg).display === "none") return;
    const sr = story.getBoundingClientRect();
    const acts = [...story.querySelectorAll<HTMLElement>("section[data-act]")].map((sec) => {
      const copy = sec.querySelector<HTMLElement>(".beat-copy")!.getBoundingClientRect();
      const kick = sec.querySelector<HTMLElement>(".kicker")!.getBoundingClientRect();
      return {
        x: Math.round(copy.left - sr.left - 28),
        top: Math.round(sec.getBoundingClientRect().top - sr.top),
        node: Math.round(kick.top + kick.height / 2 - sr.top),
        color: getComputedStyle(sec).getPropertyValue("--c1").trim(),
      };
    });
    if (!acts.length) return;
    pts = spinePoints(acts);
    ys = acts.map((a) => a.node);
    len = total(pts) || 1;
    svg.setAttribute("viewBox", `0 0 ${sr.width} ${sr.height}`);
    svg.style.height = `${sr.height}px`;
    const d = spinePath(pts);
    base.setAttribute("d", d);
    fill.setAttribute("d", d);
    fill.setAttribute("pathLength", String(len));
    fill.style.strokeDasharray = `${len} ${len}`;
    grad.replaceChildren(
      ...acts.flatMap((a, i) => {
        const at = (y: number) => String(Math.min(1, Math.max(0, y / sr.height)));
        const next = acts[i + 1]?.top ?? sr.height;
        return [a.top, next].map((y) => {
          const s = document.createElementNS(NS, "stop");
          s.setAttribute("offset", at(y));
          s.setAttribute("stop-color", a.color);
          return s;
        });
      }),
    );
    nodes.replaceChildren(
      ...acts.map((a) => {
        const c = document.createElementNS(NS, "circle");
        c.setAttribute("cx", String(a.x));
        c.setAttribute("cy", String(a.node));
        c.setAttribute("r", "5");
        c.style.setProperty("--c", a.color);
        return c;
      }),
    );
    update();
  };

  const update = () => {
    raf = 0;
    if (!pts.length) return;
    const top = story.getBoundingClientRect().top + scrollY;
    const y = scrollY + innerHeight * 0.5 - top;
    // While drawing in, the fill grows down from the viewport's top and the base runs ahead to its bottom.
    let reach = y;
    let ahead = Infinity;
    if (draw) {
      const k = Math.min(1, (performance.now() - draw.t0) / (DRAW_S * 1000));
      const e = 1 - (1 - k) ** 3;
      const from = scrollY - top;
      reach = from + (y - from) * e;
      ahead = from + innerHeight * e;
      if (k >= 1) endDraw();
      else raf = requestAnimationFrame(update);
    }
    fill.style.strokeDashoffset = String(len - lengthAt(pts, reach));
    base.style.strokeDasharray = ahead === Infinity ? "" : `${len} ${len}`;
    base.style.strokeDashoffset = ahead === Infinity ? "" : String(len - lengthAt(pts, ahead));
    nodes.querySelectorAll("circle").forEach((c, i) => {
      c.classList.toggle("on", ys[i]! <= reach);
      c.classList.toggle("off", ys[i]! > ahead);
    });
  };
  const endDraw = () => {
    const d = draw;
    draw = null;
    if (!d) return;
    d.detail.signal.removeEventListener("abort", endDraw);
    d.detail.done();
    raf ||= requestAnimationFrame(update);
  };

  document.addEventListener("spine:draw", (ev) => {
    const detail = (ev as CustomEvent<SpineDraw>).detail;
    if (!pts.length || getComputedStyle(svg).display === "none" || detail.signal.aborted) return;
    detail.handled = true;
    if (draw) endDraw();
    cancelAnimationFrame(raf);
    draw = { t0: performance.now(), detail };
    detail.signal.addEventListener("abort", endDraw, { once: true });
    update();
  });

  new ResizeObserver(build).observe(story);
  addEventListener("scroll", () => (raf ||= requestAnimationFrame(update)), { passive: true });
  build();
}
