import { SplitText } from "gsap/SplitText";
import { signalStream } from "../lib/signal";
import { createScope, warmGl, type Renderer } from "./signal-gl";
import { pickTier, stepDown, TIERS, WINDOW, type Tier } from "./tier";
import type { SceneModule } from "./types";

const RATE = 30; // new samples per second
const SEED = 2026; // the hero's still-frame seed

function createCanvas2d(canvas: HTMLCanvasElement, color: string): Renderer | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  let stroke = color;
  let w = 1;
  let h = 1;
  return {
    resize(cssW, cssH, dpr) {
      w = cssW;
      h = cssH;
      canvas.width = Math.max(1, Math.round(cssW * dpr));
      canvas.height = Math.max(1, Math.round(cssH * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    },
    setColor(c) {
      stroke = c;
    },
    draw(samples, amp) {
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "source-over";
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < samples.length; i++) {
        const v = samples[i]!;
        if (!Number.isFinite(v)) break;
        const x = (i / (samples.length - 1)) * w;
        const y = h / 2 - v * amp * (h / 2);
        if (started) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        started = true;
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.stroke();
      canvas.dispatchEvent(new Event("frame"));
    },
    dispose() {},
  };
}

function startTier(mobile: boolean): Tier {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  return pickTier({ cores: navigator.hardwareConcurrency || 4, saveData: nav.connection?.saveData === true, mobile });
}

export const scene: SceneModule = {
  prepare() {
    // Mode only chooses between the two GL tiers.
    if (!TIERS[startTier(true)].gl) return Promise.resolve();
    return warmGl();
  },
  mount(root, ctx) {
    const { gsap } = ctx;
    gsap.registerPlugin(SplitText);
    const box = root.querySelector<HTMLElement>(".trace-box")!;
    const trace = box.querySelector<SVGElement>("svg.trace")!;
    const count = ctx.mode === "desktop" ? 320 : 107;
    const dprOf = () => Math.min(window.devicePixelRatio || 1, TIERS[tier].maxDpr);
    const colorOf = () => getComputedStyle(root).color;

    let tier: Tier = startTier(ctx.mode !== "desktop");
    let canvas: HTMLCanvasElement;
    let renderer: Renderer | undefined;
    let lostHandler: (() => void) | undefined;

    const makeCanvas = () => {
      const c = document.createElement("canvas");
      c.setAttribute("data-motion-only", "");
      c.setAttribute("aria-hidden", "true");
      return c;
    };
    const size = () => renderer?.resize(box.clientWidth, box.clientHeight, dprOf());

    // Returns false only when neither renderer exists.
    const install = (want: Tier): boolean => {
      let next = makeCanvas();
      let r = TIERS[want].gl ? createScope(next, colorOf(), TIERS[want].afterglow) : null;
      let got: Tier = want;
      if (!r) {
        next = makeCanvas();
        r = createCanvas2d(next, colorOf());
        got = "low";
      }
      if (!r) return false;
      next.setAttribute("data-renderer", got === "low" ? "2d" : "webgl2");
      next.setAttribute("data-tier", got);
      lostHandler?.();
      lostHandler = undefined;
      renderer?.dispose();
      if (canvas) canvas.replaceWith(next);
      else box.append(next);
      canvas = next;
      renderer = r;
      tier = got;
      size();
      if (got !== "low") {
        // A used canvas cannot switch context type, so a lost context gets a fresh 2D canvas.
        const onLost = (e: Event) => {
          e.preventDefault();
          install("low");
        };
        canvas.addEventListener("webglcontextlost", onLost);
        lostHandler = () => canvas.removeEventListener("webglcontextlost", onLost);
      }
      return true;
    };

    const ok = install(tier);

    const stream = signalStream(SEED);
    const ring = Array.from({ length: count + 1 }, stream);
    const frame = new Array<number>(count);
    const intro = { p: 1 };
    const amp = { amp: 1 };
    let phase = 0;
    let last = -1;
    let drawn = false;
    let inView = true;
    let visible = document.visibilityState !== "hidden";
    let lastDraw = -1;
    let lastNow = -1;
    let frameMs: number[] = [];

    const rect = root.getBoundingClientRect();
    if (rect.bottom > 0 && rect.top < window.innerHeight) {
      intro.p = 0;
      gsap.to(intro, { p: 1, duration: 1.2, ease: "power2.out" });
    } else inView = false;

    const tick = (time: number) => {
      const active = inView && visible;
      if (!active) {
        last = -1;
        if (drawn) return;
      }
      const fps = TIERS[tier].fps;
      if (fps && lastDraw >= 0 && time - lastDraw < 1 / fps - 0.004) return;
      lastDraw = time;
      const dt = last < 0 ? 0 : Math.min(time - last, 0.1);
      last = time;
      if (intro.p >= 1) {
        phase += dt * RATE;
        while (phase >= 1) {
          ring.shift();
          ring.push(stream());
          phase -= 1;
        }
      }
      for (let i = 0; i < count; i++) {
        const v = ring[i]! + (ring[i + 1]! - ring[i]!) * phase;
        frame[i] = i / (count - 1) > intro.p ? NaN : v;
      }
      renderer?.draw(frame, amp.amp);
      const now = performance.now();
      if (lastNow >= 0 && now - lastNow < 250 && tier !== "low") {
        frameMs.push(now - lastNow);
        if (frameMs.length > WINDOW) frameMs.shift();
        const to = stepDown(tier, frameMs);
        if (to !== tier) {
          frameMs = [];
          install(to);
        }
      } else frameMs = [];
      lastNow = now;
      if (!drawn) {
        drawn = true;
        gsap.set(trace, { opacity: 0 });
      }
    };

    const io = new IntersectionObserver((entries) => {
      inView = entries.at(-1)!.isIntersecting;
    });
    io.observe(root);
    const ro = new ResizeObserver(() => size());
    ro.observe(box);
    const onVisibility = () => {
      visible = document.visibilityState !== "hidden";
    };
    document.addEventListener("visibilitychange", onVisibility);
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    const onScheme = () => renderer?.setColor(colorOf());
    scheme.addEventListener("change", onScheme);
    if (ok) gsap.ticker.add(tick);

    const h1 = document.querySelector<HTMLElement>("h1.name");
    const split = h1
      ? SplitText.create(h1, { type: "chars", charsClass: "char", tag: "span", smartWrap: true, aria: "auto" })
      : undefined;

    const tl = gsap.timeline({ paused: true });
    tl.to(amp, { amp: 0.35, duration: 1, ease: "none" }, 0);
    if (split && split.chars.length) {
      tl.fromTo(
        split.chars,
        { "--name-stretch": 75 },
        { "--name-stretch": 125, duration: 0.5, ease: "none", stagger: { each: 0.5 / split.chars.length } },
        0,
      );
    }

    return {
      timeline: tl,
      kind: "hero",
      cleanup() {
        gsap.ticker.remove(tick);
        gsap.killTweensOf(intro);
        io.disconnect();
        ro.disconnect();
        document.removeEventListener("visibilitychange", onVisibility);
        scheme.removeEventListener("change", onScheme);
        lostHandler?.();
        renderer?.dispose();
        canvas?.remove();
        gsap.set(trace, { clearProps: "opacity" });
        split?.revert();
      },
    };
  },
};
