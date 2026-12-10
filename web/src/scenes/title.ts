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
    // The harness scrolls a focused scene to its end; on a mouse press that shift would cancel the click.
    let pressed = false;
    const press = () => (pressed = true);
    const focus = (e: Event) => {
      if (pressed) e.stopPropagation();
      pressed = false;
    };
    link.addEventListener("pointerdown", press);
    link.addEventListener("focusin", focus);
    return {
      timeline: tl,
      kind: "inline",
      cleanup() {
        link.removeEventListener("pointerdown", press);
        link.removeEventListener("focusin", focus);
        split.revert();
      },
    };
  },
};
