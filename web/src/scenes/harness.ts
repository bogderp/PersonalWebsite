import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { startSmooth } from "./smooth";
import { MEDIA, triggerConfig } from "./triggers";
import type { MountedScene, Mode, Motion, SceneContext, SceneModule, SceneName, ThreadModule } from "./types";

const html = document.documentElement;
const headerHeight = () => document.querySelector<HTMLElement>(".site-header")?.offsetHeight ?? 0;

type Anchor = { el: Element; offset: number };

// Inside a pin the live rect is shifted, so use the pin's start instead.
function docTop(el: Element, mounted: MountedScene[]): number {
  const top = el.getBoundingClientRect().top;
  const pin = mounted.find((m) => m.pinned && m.pinTarget.contains(el));
  return pin ? pin.st.start + (top - pin.pinTarget.getBoundingClientRect().top) : top + window.scrollY;
}

function hashTarget(mounted: MountedScene[]): number | undefined {
  let id = location.hash.slice(1);
  try {
    id = decodeURIComponent(id);
  } catch {
    return undefined;
  }
  const el = id ? document.getElementById(id) : null;
  return el ? Math.max(0, docTop(el, mounted) - headerHeight()) : undefined;
}

// Pin spacers shift everything below them; keep the reader on the same content across a build.
function captureAnchor(): Anchor | undefined {
  if (window.scrollY < 1) return undefined;
  for (const el of document.querySelectorAll("main :is(h1, h2, h3, p, li, figure)")) {
    const r = el.getBoundingClientRect();
    if (r.bottom > 1 && r.height > 0) return { el, offset: r.top };
  }
  return undefined;
}

export function startHarness(
  roots: HTMLElement[],
  modules: Partial<Record<SceneName, SceneModule>>,
  thread?: ThreadModule,
): void {
  gsap.registerPlugin(ScrollTrigger);
  let mm: gsap.MatchMedia | undefined;
  let carried: Anchor | undefined;
  let first = true;
  let failed = false;

  // matchMedia reverts the old pins before build runs; the resize event fires earlier, while they stand.
  let resized: Anchor | undefined;
  let resizeTimer: ReturnType<typeof setTimeout> | undefined;
  window.addEventListener("resize", () => {
    resized ??= captureAnchor();
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => (resized = undefined), 500);
  });

  // A failure in build's first, synchronous step can only kill the context after add() returns.
  const launch = () => {
    mm = gsap.matchMedia().add(MEDIA, build);
    if (failed) mm.kill(true);
  };

  const build = (mq: gsap.Context) => {
    const { desktop, mobile, wide } = mq.conditions as Record<string, boolean>;
    if (!desktop && !mobile) return;
    const mode: Mode = desktop ? "desktop" : "mobile";
    let anchor = carried ?? resized ?? captureAnchor();
    const startY = window.scrollY;
    carried = undefined;
    let smooth: ReturnType<typeof startSmooth> | undefined;
    const ctx: SceneContext = {
      gsap,
      mode,
      wide: !!wide,
      scrollTo: (y) => (smooth ? smooth.scrollTo(y) : window.scrollTo({ top: y, behavior: "instant" })),
    };

    // A press focuses the link; scrolling then would cancel the click. Touch focuses after pointerup,
    // so pointerup only starts a grace period.
    let pointerDown = false;
    let grace: ReturnType<typeof setTimeout> | undefined;
    const press = () => {
      clearTimeout(grace);
      pointerDown = true;
    };
    const release = () => {
      clearTimeout(grace);
      pointerDown = false;
    };
    const lift = () => {
      clearTimeout(grace);
      grace = setTimeout(release, 500);
    };
    const releaseEvents = ["pointercancel", "click", "keydown"] as const;

    const mounted: MountedScene[] = [];
    const cleanups: (() => void)[] = [
      () => {
        clearTimeout(grace);
        document.removeEventListener("pointerdown", press, true);
        document.removeEventListener("pointerup", lift, true);
        for (const t of releaseEvents) document.removeEventListener(t, release, true);
      },
    ];
    const flipped: (() => boolean)[] = [];
    const vars = (motion: Motion, pinTarget: Element) =>
      triggerConfig({
        kind: motion.kind,
        mode,
        wide: !!wide,
        pinHeight: (pinTarget as HTMLElement).offsetHeight,
        viewportHeight: window.innerHeight,
        ...(motion.length !== undefined && { length: motion.length }),
      });
    // Same outcome as a failed chunk load: the still frames, with nothing half-built left behind.
    const fail = (err: unknown) => {
      failed = true;
      cleanups.forEach((fn) => fn());
      cleanups.length = 0;
      smooth?.destroy();
      smooth = undefined;
      html.dataset.motion = "off";
      console.warn("Scene motion failed to start; showing still frames.", err);
    };
    try {
      document.addEventListener("pointerdown", press, true);
      document.addEventListener("pointerup", lift, true);
      for (const t of releaseEvents) document.addEventListener(t, release, true);
      if (desktop && matchMedia("(pointer: fine)").matches) smooth = startSmooth(gsap, ScrollTrigger);
    } catch (err) {
      fail(err);
      return;
    }

    // A rebuild's own layout changes also move scrollY, so only input marks a move as the reader's.
    let readerScrolled = false;
    const onIntent = () => (readerScrolled = true);
    const intents = ["wheel", "touchmove", "keydown", "pointerdown"] as const;
    const dropIntent = () => intents.forEach((t) => window.removeEventListener(t, onIntent, true));
    intents.forEach((t) => window.addEventListener(t, onIntent, { capture: true, passive: true }));
    cleanups.push(dropIntent);

    const motions: ({ name: SceneName; root: HTMLElement; motion: Motion } | undefined)[] = [];
    const inView = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.bottom > 0 && r.top < window.innerHeight;
    };
    const mountScene = (i: number) => {
      const root = roots[i]!;
      const name = root.getAttribute("data-scene") as SceneName | null;
      const mod = name && modules[name];
      if (!name || !mod) return;
      const motion = mod.mount(root, ctx);
      if (motion.cleanup) cleanups.push(motion.cleanup);
      motions[i] = { name, root, motion };
    };
    // Until attach, a scene in view would sit at progress 0; a throwaway trigger puts it where its
    // real trigger will, so the mount frames show the right state.
    const hold = (i: number) => () => {
      mountScene(i);
      const entry = motions[i];
      if (!entry || !inView(entry.root)) return;
      const { root, motion } = entry;
      const pinTarget = motion.pinTarget ?? root.closest("section") ?? root;
      const cfg = vars(motion, pinTarget);
      const trigger = motion.trigger ?? (cfg.pin ? pinTarget : root);
      const probe = ScrollTrigger.create({ trigger, start: cfg.start, end: cfg.end });
      motion.timeline.progress(probe.progress);
      probe.kill();
    };
    const attach = () => {
      html.dataset.motion = mode;
      // The reader scrolled during the mount frames; keep them where they are, not where they were.
      dropIntent();
      const moved = readerScrolled && Math.abs(window.scrollY - startY) > 1;
      if (moved) anchor = captureAnchor();
      for (const entry of motions) {
        if (!entry) continue;
        const { name, root, motion } = entry;
        const pinTarget = motion.pinTarget ?? root.closest("section") ?? root;
        const cfg = vars(motion, pinTarget);
        const st = ScrollTrigger.create({
          animation: motion.timeline,
          trigger: motion.trigger ?? (cfg.pin ? pinTarget : root),
          pin: cfg.pin ? pinTarget : false,
          pinSpacing: cfg.pinSpacing,
          start: cfg.start,
          end: cfg.end,
          scrub: cfg.scrub,
        });
        mounted.push({ name, root, st, pinned: cfg.pin, pinTarget });
        flipped.push(() => vars(motion, pinTarget).pin !== cfg.pin);

        const onFocus = () => {
          if (!pointerDown && window.scrollY < st.end) ctx.scrollTo(st.end);
        };
        root.addEventListener("focusin", onFocus);
        cleanups.push(() => root.removeEventListener("focusin", onFocus));
      }

      if (thread) cleanups.push(thread.mount(mounted, ctx).cleanup);
      ScrollTrigger.refresh();
      const y = first && !moved ? hashTarget(mounted) : undefined;
      first = false;
      if (y !== undefined) ctx.scrollTo(y);
      else if (anchor?.el.isConnected) {
        const target = docTop(anchor.el, mounted) - anchor.offset;
        if (Math.abs(target - window.scrollY) > 1) ctx.scrollTo(Math.max(0, target));
      }
    };

    // One step per frame keeps a slow device from mounting the whole page in a single long frame;
    // data-motion is set only once the last step has attached every scene.
    const steps = [...roots.map((_, i) => hold(i)), attach];
    let frame: number | undefined;
    let task: ReturnType<typeof setTimeout> | undefined;
    let sync = true;
    const run = () => {
      try {
        mq.add(steps.shift()!);
      } catch (err) {
        fail(err);
        // Inside build, launch kills the context; afterwards the kill's cleanup clears data-motion.
        if (!sync) {
          mm?.kill(true);
          html.dataset.motion = "off";
        }
        return;
      }
      if (steps.length) frame = requestAnimationFrame(() => (task = setTimeout(run, 0)));
    };
    run();
    sync = false;
    if (failed) return;

    // MEDIA reacts only to width; a height change can flip a section between pinned and inline.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onResize = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!flipped.some((f) => f())) return;
        carried = captureAnchor();
        mm?.kill(true);
        launch();
      }, 150);
    };
    window.addEventListener("resize", onResize);

    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      clearTimeout(task);
      clearTimeout(timer);
      window.removeEventListener("resize", onResize);
      cleanups.forEach((fn) => fn());
      smooth?.destroy();
      delete html.dataset.motion;
    };
  };

  void document.fonts.ready.then(() => {
    launch();
  });
}
