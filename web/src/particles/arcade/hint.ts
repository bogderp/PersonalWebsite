// Konami hint: a glow over the matching D-pad arm or button of the game-controller formation.
import { CELL, PAD_SPOTS } from "../formations/games";

const SHOW_MS = 480;
const lit: { spot: readonly [number, number]; t0: number }[] = [];
let canvas: HTMLCanvasElement | null = null;
let raf = 0;
const out = new Float32Array(2);

function paint(now: number) {
  const api = window.__particles;
  const map = api?.screen();
  while (lit.length && now - lit[0]!.t0 > SHOW_MS) lit.shift();
  if (!canvas || !map || map.id !== "games" || !lit.length) {
    canvas?.remove();
    canvas = null;
    raf = 0;
    return;
  }
  const dpr = devicePixelRatio || 1;
  if (canvas.width !== innerWidth * dpr) [canvas.width, canvas.height] = [innerWidth * dpr, innerHeight * dpr];
  const g = canvas.getContext("2d")!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, innerWidth, innerHeight);
  g.globalCompositeOperation = map.dark ? "lighter" : "source-over";
  const edge = new Float32Array(2);
  for (const l of lit) {
    const a = 1 - (now - l.t0) / SHOW_MS;
    map.project(l.spot[0] * CELL, l.spot[1] * CELL, 0, out);
    map.project((l.spot[0] + 1.6) * CELL, l.spot[1] * CELL, 0, edge);
    const r = Math.max(14, Math.abs(edge[0]! - out[0]!) * 1.4);
    const [r0, g0, b0] = [map.c0, map.c1].map((c) => c.map((v) => Math.round(v * 255)))[map.dark ? 0 : 1]!;
    const grad = g.createRadialGradient(out[0]!, out[1]!, 0, out[0]!, out[1]!, r);
    grad.addColorStop(0, `rgba(${r0},${g0},${b0},${0.9 * a})`);
    grad.addColorStop(1, `rgba(${r0},${g0},${b0},0)`);
    g.fillStyle = grad;
    g.fillRect(out[0]! - r, out[1]! - r, r * 2, r * 2);
  }
  raf = requestAnimationFrame(paint);
}

export function flash(step: string, _at: number): void {
  const spot = (PAD_SPOTS as Record<string, readonly [number, number]>)[step === "tap" ? "a" : step];
  if (!spot || window.__particles?.screen()?.id !== "games") return;
  lit.push({ spot, t0: performance.now() });
  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;z-index:5;pointer-events:none";
    document.body.append(canvas);
  }
  if (!raf) raf = requestAnimationFrame(paint);
}
