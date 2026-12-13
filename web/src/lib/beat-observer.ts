// Beat reach for visitors the director never serves (no GL, reduced motion, fallback).
export interface BeatSeen {
  index: number;
  el: Element;
}

/** `running` is checked at fire time so a director that starts late silences this. */
export function observeBeats(
  beats: Element[],
  fire: (b: BeatSeen) => void,
  running: () => boolean,
  IO: typeof IntersectionObserver = IntersectionObserver,
): () => void {
  const index = new Map<Element, number>(beats.map((el, i) => [el, i]));
  const done = new Set<Element>();
  const io = new IO(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting || done.has(e.target)) continue;
        done.add(e.target);
        io.unobserve(e.target);
        if (!running()) fire({ index: index.get(e.target)!, el: e.target });
      }
    },
    { rootMargin: "-40% 0px -40% 0px" },
  );
  beats.forEach((b) => io.observe(b));
  return () => io.disconnect();
}
