const reduced = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const MS = 420;
const RISE_MS = 560;
// Position gets a barely-there overshoot, scale a clearer one; splitting them keeps long hops from bouncing.
const SLIDE = "cubic-bezier(0.2, 1.08, 0.3, 1)";
const POP = "cubic-bezier(0.34, 1.7, 0.5, 1)";

/** Rises the bubble straight up the right edge from the input into place (owner: no diagonal). */
export function flyIn(bubble: HTMLElement, input: DOMRect): void {
  if (reduced() || typeof bubble.animate !== "function") return;
  const to = bubble.getBoundingClientRect();
  if (!to.width) return;
  const dy = input.top + input.height / 2 - (to.top + to.height / 2);
  bubble.dataset.sending = "";
  bubble.style.transformOrigin = "100% 50%"; // scale from the right edge so it stays right-aligned
  const o = { duration: RISE_MS, fill: "backwards" as const };
  const anims = [
    bubble.animate({ translate: [`0 ${dy}px`, "0 0"] }, { ...o, easing: SLIDE }),
    bubble.animate({ scale: ["0.9", "1"] }, { ...o, easing: POP }),
    bubble.animate({ backgroundColor: ["transparent", getComputedStyle(bubble).backgroundColor] }, { ...o, easing: "ease-out" }),
  ];
  void Promise.all(anims.map((a) => a.finished)).then(
    () => done(bubble),
    () => done(bubble),
  );
}

function done(bubble: HTMLElement): void {
  delete bubble.dataset.sending;
  bubble.style.transformOrigin = "";
}

/** Scrolls the thread so `turn` sits at its top, sliding what was on screen up and away. */
export function pushUp(thread: HTMLElement, turn: HTMLElement, others: HTMLElement[]): void {
  const before = others.map((el) => el.getBoundingClientRect().top);
  const pad = parseFloat(getComputedStyle(thread).paddingTop) || 0;
  thread.scrollTop += turn.getBoundingClientRect().top - thread.getBoundingClientRect().top - pad;
  if (reduced()) return;
  others.forEach((el, i) => {
    const d = before[i]! - el.getBoundingClientRect().top;
    if (d && typeof el.animate === "function") el.animate({ translate: ["0 " + d + "px", "0 0"] }, { duration: MS, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
  });
}
