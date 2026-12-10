import { ScrambleTextPlugin } from "gsap/ScrambleTextPlugin";
import type { SceneModule } from "./types";

const CODE = "RUN";
const LAND = 0.25;
const SPREAD = 0.35;

export const scene: SceneModule = {
  mount(root, ctx) {
    const { gsap } = ctx;
    gsap.registerPlugin(ScrambleTextPlugin);
    const tl = gsap.timeline({ paused: true });

    const wideEl = root.querySelector<HTMLElement>(".wide");
    const wide = !!wideEl && wideEl.offsetParent !== null;
    const list = root.querySelector<HTMLElement>(wide ? ".strip" : ".narrow");
    const items = [...root.querySelectorAll<HTMLElement>(wide ? ".band" : ".fill")];
    if (!list || !items.length) return { timeline: tl, kind: "pinned" };
    const n = items.length;

    const ticks = items.map((it) => [...it.querySelectorAll<HTMLElement>(".promo, .notch")]);
    const labels = wide ? items.map((it) => it.querySelector<HTMLElement>(".label")!) : [];
    const kept = labels.map((l) => l.textContent ?? "");
    const years = wide ? root.querySelector<HTMLElement>(".years") : null;
    const touched = [...items, ...ticks.flat(), ...(years ? [years] : [])];
    const styles = touched.map((el) => el.getAttribute("style"));

    // One synchronous block: the browser never paints the start-layout class.
    list.classList.add("as-strip");
    const from = items.map((it) => it.getBoundingClientRect());
    list.classList.remove("as-strip");
    items.forEach((it, i) => {
      const f = from[i]!;
      const to = it.getBoundingClientRect();
      const sx = to.width > 0 ? f.width / to.width : 1;
      const sy = to.height > 0 ? f.height / to.height : 1;
      tl.fromTo(
        it,
        { x: f.left - to.left, y: f.top - to.top, scaleX: sx, scaleY: sy, transformOrigin: "0 0" },
        { x: 0, y: 0, scaleX: 1, scaleY: 1, ease: "none", duration: LAND, immediateRender: true },
        (i * SPREAD) / n,
      );
    });

    items.forEach((_, i) => {
      const landed = (i * SPREAD) / n + LAND;
      if (ticks[i]!.length) tl.fromTo(ticks[i]!, { scaleY: 0 }, { scaleY: 1, ease: "none", duration: 0.1 }, landed);
      const label = labels[i];
      if (label) {
        label.textContent = CODE;
        tl.to(
          label,
          { duration: 0.15, ease: "none", scrambleText: { text: kept[i]!, chars: "RUNIDLEDOWN", speed: 0.4 } },
          landed,
        );
      }
    });
    if (years) tl.fromTo(years, { opacity: 0 }, { opacity: 1, ease: "none", duration: 0.1 }, 0.9);
    tl.set({}, {}, 1);

    return {
      timeline: tl,
      kind: "pinned",
      cleanup() {
        tl.kill();
        touched.forEach((el, i) => (styles[i] === null ? el.removeAttribute("style") : el.setAttribute("style", styles[i]!)));
        labels.forEach((l, i) => (l.textContent = kept[i]!));
        list.classList.remove("as-strip");
      },
    };
  },
};
