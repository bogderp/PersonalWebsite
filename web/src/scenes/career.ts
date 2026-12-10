import { Flip } from "gsap/Flip";
import { ScrambleTextPlugin } from "gsap/ScrambleTextPlugin";
import type { SceneModule } from "./types";

export const scene: SceneModule = {
  mount(_root, ctx) {
    ctx.gsap.registerPlugin(Flip, ScrambleTextPlugin);
    return { timeline: ctx.gsap.timeline({ paused: true }), kind: "pinned" };
  },
};
