import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import type { ThreadModule } from "./types";

export const thread: ThreadModule = {
  mount(_scenes, ctx) {
    ctx.gsap.registerPlugin(DrawSVGPlugin, MotionPathPlugin);
    return { cleanup() {} };
  },
};
