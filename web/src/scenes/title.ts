import { SplitText } from "gsap/SplitText";
import type { SceneModule } from "./types";

export const scene: SceneModule = {
  mount(_root, ctx) {
    ctx.gsap.registerPlugin(SplitText);
    return { timeline: ctx.gsap.timeline({ paused: true }), kind: "inline" };
  },
};
