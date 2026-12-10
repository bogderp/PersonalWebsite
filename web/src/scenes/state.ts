import { MorphSVGPlugin } from "gsap/MorphSVGPlugin";
import type { SceneModule } from "./types";

export const scene: SceneModule = {
  mount(root, ctx) {
    const { gsap } = ctx;
    gsap.registerPlugin(MorphSVGPlugin);
    const noise = root.querySelector<SVGPathElement>("path.noise")!;
    const step = root.querySelector<SVGPathElement>("path.step")!;
    const spans = root.querySelectorAll(".strip span");

    const tl = gsap.timeline({ paused: true, defaults: { ease: "none" } });
    tl.set(noise, { opacity: 1, immediateRender: true }, 0);
    tl.set(step, { opacity: 0, immediateRender: true }, 0);
    // The step element itself is the target shape, so its d is read and never written.
    tl.to(noise, { morphSVG: { shape: step }, duration: 0.5, immediateRender: true }, 0);
    tl.fromTo(noise, { opacity: 1 }, { opacity: 0, duration: 0.01, immediateRender: true }, 0.5);
    tl.fromTo(step, { opacity: 0 }, { opacity: 1, duration: 0.01, immediateRender: true }, 0.5);
    tl.fromTo(
      spans,
      { scaleX: 0 },
      { scaleX: 1, duration: 0.1, stagger: 0.3 / spans.length, immediateRender: true },
      0.5,
    );
    tl.set({}, {}, 1); // pads the timeline to 1 so the scroll range maps to the design's units
    return { timeline: tl, kind: "pinned" };
  },
};
