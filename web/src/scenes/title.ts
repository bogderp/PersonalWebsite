import { SplitText } from "gsap/SplitText";
import type { SceneModule } from "./types";

export const scene: SceneModule = {
  mount(root, ctx) {
    const { gsap } = ctx;
    gsap.registerPlugin(SplitText);
    const tl = gsap.timeline({ paused: true });
    // Split the link, not the h3: aria "auto" drops nested semantics, so the label must sit on the link.
    const link = root.querySelector<HTMLElement>("a");
    if (!link) return { timeline: tl, kind: "inline" };
    const split = SplitText.create(link, {
      type: "words",
      wordsClass: "word",
      tag: "span",
      mask: "words",
      aria: "auto",
    });
    if (split.words.length) {
      tl.fromTo(
        split.words,
        { yPercent: 100 },
        {
          yPercent: 0,
          duration: 0.5,
          stagger: 0.5 / split.words.length,
          ease: "none",
          immediateRender: true,
        },
        0,
      );
    }
    return { timeline: tl, kind: "inline", cleanup: () => split.revert() };
  },
};
