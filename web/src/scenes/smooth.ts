import type { gsap } from "gsap";
import Lenis from "lenis";
import type { ScrollTrigger } from "gsap/ScrollTrigger";

export function startSmooth(g: typeof gsap, st: typeof ScrollTrigger): { scrollTo(y: number): void; destroy(): void } {
  const lenis = new Lenis({ autoRaf: false, anchors: true });
  const tick = (time: number) => lenis.raf(time * 1000);
  lenis.on("scroll", st.update);
  g.ticker.add(tick);
  g.ticker.lagSmoothing(0);
  return {
    // Lenis clamps to a limit that lags pin spacers, so re-measure first.
    scrollTo: (y) => {
      lenis.resize();
      lenis.scrollTo(y, { immediate: true });
    },
    destroy() {
      g.ticker.remove(tick);
      g.ticker.lagSmoothing(500, 33);
      lenis.destroy();
    },
  };
}
