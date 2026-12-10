import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { placeOnPath } from "../lib/path-point";
import type { SceneModule } from "./types";

const SVG = "http://www.w3.org/2000/svg";
const STAGES = 6;

export const scene: SceneModule = {
  mount(root, ctx) {
    const { gsap } = ctx;
    gsap.registerPlugin(DrawSVGPlugin);
    const tl = gsap.timeline({ paused: true, defaults: { ease: "none" } });
    const motion = { timeline: tl, kind: "pinned" as const, length: 3 };

    const svg = [...root.querySelectorAll<SVGSVGElement>("svg.graph")].find((s) => getComputedStyle(s).display !== "none");
    if (!svg) return motion;

    // Clones carry the dash styles; the originals keep their phase 1 geometry and stroke.
    const added: Element[] = [];
    const originals = [...svg.querySelectorAll<SVGPathElement>("path.line")];
    const clones = originals.map((orig) => {
      const c = orig.cloneNode(true) as SVGPathElement;
      c.classList.add("draw");
      c.setAttribute("data-motion-only", "");
      // DrawSVG compensates for the scale only when this is an attribute, not CSS.
      c.setAttribute("vector-effect", "non-scaling-stroke");
      c.removeAttribute("data-branch");
      c.removeAttribute("data-stage");
      orig.after(c);
      added.push(c);
      return c;
    });
    const trunkClone = clones[0]!;
    const branchClones = originals.map((o, i) => ({ o, c: clones[i]! })).filter(({ o }) => o.hasAttribute("data-branch"));

    tl.set(originals, { opacity: 0, immediateRender: true }, 0);
    // Opacity gates each clone so a zero-length dash never shows a round-cap dot.
    tl.set(clones, { opacity: 0, immediateRender: true }, 0);
    tl.to(trunkClone, { opacity: 1, duration: 0.01 }, 0);
    tl.fromTo(trunkClone, { drawSVG: "0% 0%" }, { drawSVG: "0% 100%", duration: STAGES, immediateRender: true }, 0);

    branchClones.forEach(({ o, c }) => {
      tl.to(c, { opacity: 1, duration: 0.01 }, 1);
      tl.fromTo(c, { drawSVG: "0% 0%" }, { drawSVG: "0% 100%", duration: 3.5, immediateRender: true }, 1);

      const token = document.createElementNS(SVG, "circle");
      token.setAttribute("class", "token");
      token.setAttribute("r", "4");
      token.setAttribute("data-motion-only", "");
      token.style.fill = "var(--accent-ink)";
      svg.append(token);
      added.push(token);
      tl.set(token, { opacity: 0, immediateRender: true }, 0);
      tl.to(token, { opacity: 1, duration: 0.01 }, 1);
      const run = { p: 0 };
      tl.fromTo(
        run,
        { p: 0 },
        {
          p: 1,
          duration: 3.5,
          immediateRender: true,
          onUpdate() {
            const at = placeOnPath(o, run.p);
            token.setAttribute("cx", String(at.x));
            token.setAttribute("cy", String(at.y));
          },
        },
        1,
      );
      tl.to(token, { opacity: 0, duration: 0.01 }, 4.49);
    });

    for (let k = 2; k <= STAGES; k++) {
      const circles = svg.querySelectorAll(`circle[data-stage="${k}"]`);
      tl.fromTo(circles, { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.4, immediateRender: true }, k - 1);
    }

    root.querySelectorAll<HTMLElement>("li[data-stage]").forEach((li) => {
      const k = Number(li.dataset.stage);
      const dot = li.querySelector(".indicator");
      if (!dot) return;
      tl.fromTo(dot, { opacity: 0 }, { opacity: 1, duration: 0.15, immediateRender: true }, k - 1);
      tl.to(dot, { opacity: 0, duration: 0.15 }, k < STAGES ? k : STAGES - 0.15);
    });

    tl.to(originals, { opacity: 1, duration: 0.01 }, 5.99);
    tl.to(clones, { opacity: 0, duration: 0.01 }, 5.99);

    return { ...motion, cleanup: () => added.forEach((el) => el.remove()) };
  },
};
