import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import type { SceneModule } from "./types";

const SVG_NS = "http://www.w3.org/2000/svg";
const STROKED = "path, rect, line, circle";

export const scene: SceneModule = {
  mount(root, ctx) {
    const g = ctx.gsap;
    g.registerPlugin(DrawSVGPlugin);
    const svg = root.querySelector("svg");
    const timeline = g.timeline({ paused: true, defaults: { ease: "none" } });
    const body = root.parentElement?.querySelector(".body");
    const overlays: SVGGElement[] = [];

    if (svg) {
      const steps = Math.max(0, ...[...svg.querySelectorAll("[data-step]")].map((el) => +el.getAttribute("data-step")!));
      for (let k = 1; k <= steps; k++) {
        const group = svg.querySelector(`[data-step="${k}"]`);
        if (!group) continue;
        const clones: SVGElement[] = [];
        const overlay = document.createElementNS(SVG_NS, "g");
        overlay.setAttribute("data-motion-only", "");
        overlay.setAttribute("data-draw", String(k));
        // Clones draw the outline; the original keeps its own geometry and fades in.
        for (const el of group.querySelectorAll<SVGElement>(STROKED)) {
          if (el.closest("[data-step-out]") || getComputedStyle(el).stroke === "none") continue;
          const clone = el.cloneNode(false) as SVGElement;
          clone.setAttribute("fill", "none");
          clone.removeAttribute("fill-opacity");
          clone.removeAttribute("class");
          overlay.append(clone);
          clones.push(clone);
        }
        if (clones.length) {
          svg.append(overlay);
          overlays.push(overlay);
          timeline.fromTo(clones, { drawSVG: "0%", opacity: 0 }, { drawSVG: "100%", opacity: 1, duration: 0.4 }, k - 1);
          timeline.to(clones, { opacity: 0, duration: 0.4 }, k - 0.6);
        }
        timeline.fromTo(group, { opacity: 0 }, { opacity: 1, duration: 0.4 }, k - 0.6);
      }

      for (const out of svg.querySelectorAll("[data-step-out]")) {
        const k = +out.getAttribute("data-step-out")!;
        timeline.set(out, { opacity: 1 }, 0);
        timeline.to(out, { opacity: 0, duration: 0.5 }, k - 1);
      }
    }

    return {
      timeline,
      kind: "aside",
      trigger: ctx.wide ? body ?? root : root,
      cleanup: () => overlays.forEach((o) => o.remove()),
    };
  },
};
