import { MorphSVGPlugin } from "gsap/MorphSVGPlugin";
import type { SceneModule } from "./types";

export const scene: SceneModule = {
  mount(_root, ctx) {
    ctx.gsap.registerPlugin(MorphSVGPlugin);
    return { timeline: ctx.gsap.timeline({ paused: true }), kind: "pinned" };
  },
};
