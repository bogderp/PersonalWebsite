import type { Page } from "@playwright/test";

export interface Frames {
  layoutReads: number;
  /** Call sites of the first in-frame layout reads, so a failure names its cause. */
  readSites: string[];
  /** The first DOM writes seen, as `tag.class[attr]`. */
  writes: string[];
  uploads: number;
  loads: number;
  mutations: number;
  frames: number;
  loafP95: number;
  loafMax: number;
  tickMsMedian: number;
  /** Largest simulated time per frame (sum of the sim's uDt steps), seconds. */
  maxSimDt: number;
  /** Longest wall gap between two frames, ms. */
  maxGapMs: number;
}

interface Probe {
  layoutReads: number;
  readSites: string[];
  /** The first DOM writes seen, as `tag.class[attr]`. */
  writes: string[];
  uploads: number;
  loads: number;
  mutations: number;
  frames: number;
  loaf: number[];
  tick: number[];
  maxSimDt: number;
  /** Longest wall gap between two frames, ms. */
  maxGapMs: number;
  reset(): void;
  read(): Frames;
}

/** Call before `goto`. Counts work done inside rAF callbacks; DOM writes are counted anywhere under main and the timeline. */
export async function instrumentFrames(page: Page): Promise<void> {
  await page.addInitScript(() => {
    let mo: MutationObserver | null = null;
    // The host adds into this what the worker engine really uploaded and simulated.
    const worker = { uploads: 0, maxDt: 0, maxSimDt: 0 };
    (window as unknown as { __particlesProbe: typeof worker }).__particlesProbe = worker;
    const p: Probe = {
      layoutReads: 0, readSites: [], writes: [], uploads: 0, loads: 0, mutations: 0, frames: 0, loaf: [], tick: [], maxSimDt: 0, maxGapMs: 0,
      reset() {
        mo?.takeRecords();
        this.layoutReads = this.uploads = this.loads = this.mutations = this.frames = 0;
        this.loaf = [];
        this.tick = [];
        this.readSites = [];
        this.writes = [];
        this.maxSimDt = 0;
        this.maxGapMs = 0;
        worker.uploads = worker.maxDt = worker.maxSimDt = 0;
      },
      read() {
        note(mo?.takeRecords() ?? []);
        const s = [...this.tick].sort((a, b) => a - b);
        const l = [...this.loaf].sort((a, b) => a - b);
        return {
          layoutReads: this.layoutReads, readSites: this.readSites, writes: this.writes, uploads: this.uploads + worker.uploads, loads: this.loads, mutations: this.mutations,
          frames: this.frames,
          loafP95: l[Math.floor(l.length * 0.95)] ?? 0,
          loafMax: l.at(-1) ?? 0,
          tickMsMedian: s[Math.floor(s.length / 2)] ?? 0,
          maxSimDt: Math.max(this.maxSimDt, worker.maxSimDt), maxGapMs: this.maxGapMs,
        };
      },
    };
    (window as unknown as { __frames: Probe }).__frames = p;
    const note = (rs: MutationRecord[]) => {
      p.mutations += rs.length;
      for (const r of rs) {
        const el = r.target as Element;
        if (p.writes.length < 8) p.writes.push(`${el.tagName?.toLowerCase()}.${String(el.className ?? "").split(" ")[0]}[${r.attributeName}]`);
      }
    };
    let inRaf = false;
    let frameUploads = 0;
    let frameDt = 0;
    let lastT = 0;

    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) =>
      raf((t) => {
        inRaf = true;
        if (lastT) p.maxGapMs = Math.max(p.maxGapMs, t - lastT);
        lastT = t;
        frameUploads = 0;
        frameDt = 0;
        const t0 = performance.now();
        try {
          cb(t);
        } finally {
          inRaf = false;
          p.frames++;
          p.tick.push(performance.now() - t0);
          if (frameUploads) p.loads++;
          p.maxSimDt = Math.max(p.maxSimDt, frameDt);
        }
      });

    const wrap = (proto: object, name: string, hit: () => void) => {
      const orig = (proto as Record<string, (...a: unknown[]) => unknown>)[name];
      if (!orig) return;
      (proto as Record<string, unknown>)[name] = function (this: unknown, ...a: unknown[]) {
        if (inRaf) hit();
        return orig.apply(this, a);
      };
    };
    const read = () => {
      if (!inRaf) return;
      p.layoutReads++;
      if (p.readSites.length < 8) p.readSites.push((new Error().stack ?? "").split("\n").slice(3, 7).join(" < "));
    };
    wrap(Element.prototype, "getBoundingClientRect", read);
    wrap(Range.prototype, "getBoundingClientRect", read);
    wrap(Element.prototype, "getClientRects", read);
    wrap(window, "getComputedStyle", read);
    for (const prop of ["offsetTop", "offsetHeight", "offsetWidth", "offsetLeft"]) {
      const d = Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop);
      if (!d?.get) continue;
      const get = d.get;
      Object.defineProperty(HTMLElement.prototype, prop, {
        ...d,
        get(this: HTMLElement) {
          read();
          return get.call(this);
        },
      });
    }
    const upload = () => {
      p.uploads++;
      frameUploads++;
    };
    for (const C of [WebGL2RenderingContext, WebGLRenderingContext]) {
      wrap(C.prototype, "texImage2D", upload);
      wrap(C.prototype, "texSubImage2D", upload);
      wrap(C.prototype, "bufferData", upload);
    }
    // A formation handed to the worker engine is a load; the worker reports the uploads it causes.
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, m: { op?: string }, ...rest: never[]) {
      if (inRaf && m?.op === "formation") p.loads++;
      return (post as (...a: unknown[]) => void).call(this, m, ...rest);
    } as typeof post;
    // Locations carry their uniform name so the sim step (uDt) can be summed per frame.
    const glp = WebGL2RenderingContext.prototype;
    const getLoc = glp.getUniformLocation;
    glp.getUniformLocation = function (prog, name) {
      const l = getLoc.call(this, prog, name);
      if (l) (l as unknown as { n: string }).n = name;
      return l;
    };
    const u1f = glp.uniform1f;
    glp.uniform1f = function (loc, v) {
      if (inRaf && (loc as unknown as { n?: string } | null)?.n === "uDt") frameDt += v;
      return u1f.call(this, loc, v);
    };

    document.addEventListener("DOMContentLoaded", () => {
      mo = new MutationObserver(note);
      for (const sel of ["main", "nav.timeline"]) {
        const el = document.querySelector(sel);
        if (el) mo.observe(el, { attributes: true, subtree: true });
      }
    });
    try {
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) p.loaf.push(e.duration);
      }).observe({ type: "long-animation-frame", buffered: true });
    } catch {
      /* unsupported */
    }
  });
}

export const resetFrames = (page: Page): Promise<void> =>
  page.evaluate(() => (window as unknown as { __frames: Probe }).__frames.reset());

export const readFrames = (page: Page): Promise<Frames> =>
  page.evaluate(() => (window as unknown as { __frames: Probe }).__frames.read());
