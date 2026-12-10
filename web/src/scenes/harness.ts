import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { startSmooth } from "./smooth";
import { MEDIA, triggerConfig } from "./triggers";
import type { MountedScene, Mode, SceneContext, SceneModule, SceneName, ThreadModule } from "./types";

const html = document.documentElement;
const headerHeight = () => document.querySelector<HTMLElement>(".site-header")?.offsetHeight ?? 0;

function hashTarget(mounted: MountedScene[]): number | undefined {
  const id = decodeURIComponent(location.hash.slice(1));
  const el = id ? document.getElementById(id) : null;
  if (!el) return undefined;
  const top = el.getBoundingClientRect().top;
  // Inside a pinned section the live rect is shifted by the pin; use the pin's start instead.
  const pin = mounted.find((m) => m.pinned && m.pinTarget.contains(el));
  const y = pin
    ? pin.st.start + (top - pin.pinTarget.getBoundingClientRect().top)
    : top + window.scrollY;
  return Math.max(0, y - headerHeight());
}

export function startHarness(
  roots: HTMLElement[],
  modules: Partial<Record<SceneName, SceneModule>>,
  thread?: ThreadModule,
): void {
  gsap.registerPlugin(ScrollTrigger);
  void document.fonts.ready.then(() => {
    gsap.matchMedia().add(MEDIA, (mm) => {
      const { desktop, mobile, wide } = mm.conditions as Record<string, boolean>;
      if (!desktop && !mobile) return;
      const mode: Mode = desktop ? "desktop" : "mobile";
      html.dataset.motion = mode;

      const smooth = desktop && matchMedia("(pointer: fine)").matches ? startSmooth(gsap, ScrollTrigger) : undefined;
      const ctx: SceneContext = {
        gsap,
        mode,
        wide: !!wide,
        scrollTo: smooth ? smooth.scrollTo : (y) => window.scrollTo({ top: y, behavior: "instant" }),
      };

      const mounted: MountedScene[] = [];
      const cleanups: (() => void)[] = [];
      for (const root of roots) {
        const name = root.getAttribute("data-scene") as SceneName | null;
        const mod = name && modules[name];
        if (!name || !mod) continue;
        const motion = mod.mount(root, ctx);
        if (motion.cleanup) cleanups.push(motion.cleanup);
        const pinTarget = motion.pinTarget ?? root.closest("section") ?? root;
        const cfg = triggerConfig({
          kind: motion.kind,
          mode,
          wide: !!wide,
          pinHeight: (pinTarget as HTMLElement).offsetHeight,
          viewportHeight: window.innerHeight,
          ...(motion.length !== undefined && { length: motion.length }),
        });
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

        const onFocus = () => {
          if (window.scrollY < st.end) ctx.scrollTo(st.end);
        };
        root.addEventListener("focusin", onFocus);
        cleanups.push(() => root.removeEventListener("focusin", onFocus));
      }

      if (thread) cleanups.push(thread.mount(mounted, ctx).cleanup);
      ScrollTrigger.refresh();
      const y = hashTarget(mounted);
      if (y !== undefined) ctx.scrollTo(y);

      return () => {
        cleanups.forEach((fn) => fn());
        smooth?.destroy();
        delete html.dataset.motion;
      };
    });
  });
}
