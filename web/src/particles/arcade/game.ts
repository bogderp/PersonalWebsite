// The particle arcade: a block-breaker over the page. Loaded only once the Konami code is entered.
import { clamp01, smooth } from "../math";
import { createTilt, TILT_MAX } from "../tilt";
import type { StoryApi } from "../types";
import { sample } from "./bricks";
import { makeWorld, movePaddle, PADDLE_H, stepWorld, type World } from "./physics";

const ROUND_S = 45;
const BURST_S = 0.9;
const GATHER_S = 1.3;
const HOLD_S = 3;
const RETURN_S = 1.1;
const SIGN_OFF = "thanks for playing";

type Phase = "burst" | "play" | "gather" | "hold" | "return";
const ease = (t: number) => smooth(clamp01(t));

let running = false;

export function textDots(score: number, total: number, w: number, h: number): { x: number; y: number }[] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.textAlign = "center";
  g.textBaseline = "middle";
  const big = Math.min(w * 0.16, 120);
  g.font = `700 ${big}px sans-serif`;
  g.fillText(`${score} / ${total}`, w / 2, h * 0.4);
  g.font = `500 ${Math.min(w * 0.075, 44)}px sans-serif`;
  g.fillText(SIGN_OFF, w / 2, h * 0.4 + big * 0.9);
  const px = g.getImageData(0, 0, w, h).data;
  const step = 3;
  const out: { x: number; y: number }[] = [];
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (px[(y * w + x) * 4 + 3]! > 128) out.push({ x, y });
  return out;
}

export function startArcade(api: StoryApi | undefined): void {
  const map = api?.screen();
  if (running || !api || !map) return;
  const w = innerWidth;
  const h = innerHeight;
  const field = sample(map, w, h);
  if (field.bricks.length < 8) return;
  running = true;
  const reduceMq = matchMedia("(prefers-reduced-motion: reduce)");
  const prevFocus = document.activeElement as HTMLElement | null;
  const abort = new AbortController();
  const on = <T extends EventTarget>(t: T, type: string, f: (e: never) => void, o: AddEventListenerOptions = {}) =>
    t.addEventListener(type, f as EventListener, { ...o, signal: abort.signal });

  const live = document.createElement("div");
  live.setAttribute("role", "status");
  live.setAttribute("aria-live", "polite");
  live.style.cssText = "position:fixed;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap";
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;z-index:60;touch-action:none;cursor:none";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "arcade-close";
  close.textContent = "Close game (Esc)";
  document.body.append(canvas, close, live);
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const g = canvas.getContext("2d")!;
  const say = (t: string) => (live.textContent = t);
  say("Particle arcade started. Move the mouse or drag to steer the paddle, tilt your phone if it supports it. Press Escape to quit.");
  close.focus({ preventScroll: true });
  api.hold(1);

  const wd: World = makeWorld(w, h, field.bricks, field.radius);
  const homes = field.bricks.map((b) => ({ x: b.x, y: b.y }));
  const fling = field.bricks.map(() => {
    const a = Math.random() * Math.PI * 2;
    const d = 80 + Math.random() * 220;
    return { x: Math.cos(a) * d, y: Math.sin(a) * d };
  });
  const dark = map.dark;
  const fg = dark ? "236,235,230" : "22,22,28";
  const gr = map.ground.map((v) => Math.round(v * 255));
  const tilt = createTilt({ allowed: () => matchMedia("(pointer: coarse)").matches && !reduceMq.matches });
  tilt.setActive(true);

  let phase: Phase = "burst";
  let pt = 0;
  let timeLeft = ROUND_S;
  let target = w / 2;
  let pointerAt = 0;
  let dots: { x: number; y: number; sx: number; sy: number }[] = [];
  let quit = false;
  let alpha = 0;
  let last = performance.now();
  let raf = 0;

  const toPhase = (p: Phase) => ((phase = p), (pt = 0));
  const finish = (why: "cleared" | "lost" | "time") => {
    const total = wd.bricks.length;
    const t = textDots(wd.score, total, w, h);
    dots = t.map((d, i) => {
      const s = homes[i % homes.length]!;
      return { ...d, sx: s.x, sy: s.y };
    });
    say(`${why === "cleared" ? "All bricks cleared." : why === "lost" ? "Ball lost." : "Time is up."} Score ${wd.score} of ${total}. ${SIGN_OFF}.`);
    toPhase("gather");
  };
  const exit = () => {
    if (quit) return;
    quit = true;
    say("Game closed.");
    if (phase !== "return") toPhase("return");
  };
  const teardown = () => {
    cancelAnimationFrame(raf);
    abort.abort();
    tilt.setActive(false);
    api.hold(0);
    canvas.remove();
    close.remove();
    // Leave the message in the DOM briefly so the announcement is read.
    setTimeout(() => live.remove(), 4000);
    if (prevFocus?.isConnected) prevFocus.focus({ preventScroll: true });
    running = false;
  };

  const move = (e: PointerEvent) => {
    target = e.clientX;
    pointerAt = performance.now();
  };
  on(canvas, "pointermove", move);
  on(canvas, "pointerdown", move);
  on(canvas, "wheel", (e: WheelEvent) => (e.preventDefault(), e.stopPropagation()), { passive: false });
  on(window, "keydown", (e: KeyboardEvent) => {
    if (e.key === "Escape") exit();
    else if (e.key === "ArrowLeft") (target = wd.paddle.x - 40), (pointerAt = performance.now());
    else if (e.key === "ArrowRight") (target = wd.paddle.x + 40), (pointerAt = performance.now());
  });
  on(close, "click", exit);
  on(reduceMq, "change", () => reduceMq.matches && exit());

  const frame = (now: number) => {
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    pt += dt;
    if (phase === "burst") {
      alpha = Math.min(1, pt / 0.4);
      if (pt >= BURST_S) toPhase("play");
    } else if (phase === "play") {
      const t = tilt.step(dt, false);
      if (tilt.live(now) && now - pointerAt > 700) target = w / 2 + (t ? (t.yaw / TILT_MAX) * (w / 2) : 0);
      movePaddle(wd, wd.paddle.x + (target - wd.paddle.x) * Math.min(1, dt * 22));
      timeLeft -= dt;
      const r = stepWorld(wd, dt);
      if (r.cleared) finish("cleared");
      else if (r.lost) finish("lost");
      else if (timeLeft <= 0) finish("time");
    } else if (phase === "gather" && pt >= GATHER_S) toPhase("hold");
    else if (phase === "hold" && pt >= HOLD_S) toPhase("return");
    if (phase === "return") {
      alpha = Math.max(0, 1 - pt / RETURN_S);
      api.hold(alpha > 0.5 ? 1 : 0);
      if (pt >= RETURN_S) return teardown();
    }
    draw(now);
    raf = requestAnimationFrame(frame);
  };

  const draw = (now: number) => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.fillStyle = `rgba(${gr[0]},${gr[1]},${gr[2]},${0.86 * alpha})`;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = alpha;
    const playing = phase === "burst" || phase === "play";
    if (playing || quit) {
      const k = phase === "burst" ? ease(pt / BURST_S) : 1;
      wd.bricks.forEach((b, i) => {
        if (!b.alive) return;
        const f = fling[i]!;
        g.fillStyle = field.bricks[i]!.color;
        g.beginPath();
        g.arc(b.x + f.x * (1 - k), b.y + f.y * (1 - k), wd.brickR, 0, 7);
        g.fill();
      });
    }
    if (playing && !quit) {
      g.fillStyle = `rgb(${fg})`;
      const p = wd.paddle;
      g.beginPath();
      g.roundRect(p.x - p.w / 2, p.y, p.w, PADDLE_H, 4);
      g.fill();
      g.beginPath();
      g.arc(wd.ball.x, wd.ball.y, wd.ball.r, 0, 7);
      g.fill();
      g.font = "600 14px sans-serif";
      g.textAlign = "left";
      g.fillText(`score ${wd.score}`, 20, 34);
      g.textAlign = "right";
      g.fillText(`${Math.max(0, Math.ceil(timeLeft))}s`, w - 20, 34 + 44);
    }
    if (!playing && dots.length && !quit) {
      const k = phase === "gather" ? ease(pt / GATHER_S) : phase === "hold" ? 1 : 1 - ease(pt / RETURN_S);
      g.fillStyle = `rgb(${fg})`;
      for (const d of dots) g.fillRect(d.sx + (d.x - d.sx) * k - 1.4, d.sy + (d.y - d.sy) * k - 1.4, 2.8, 2.8);
    }
    g.globalAlpha = 1;
    void now;
  };
  raf = requestAnimationFrame(frame);
}
