import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import type { SceneModule } from "./types";

export const scene: SceneModule = {
  mount(_root, ctx) {
    ctx.gsap.registerPlugin(DrawSVGPlugin, MotionPathPlugin);
    return { timeline: ctx.gsap.timeline({ paused: true }), kind: "pinned", length: 3 };
  },
};
