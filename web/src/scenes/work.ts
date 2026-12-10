import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import type { SceneModule } from "./types";

export const scene: SceneModule = {
  mount(root, ctx) {
    ctx.gsap.registerPlugin(DrawSVGPlugin);
    const body = root.parentElement?.querySelector(".body");
    return { timeline: ctx.gsap.timeline({ paused: true }), kind: "aside", ...(body && { trigger: body }) };
  },
};
