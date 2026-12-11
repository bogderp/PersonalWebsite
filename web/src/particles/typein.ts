/** Typing length for `chars` characters: quick whatever the copy's length (owner: "quickly typed in"). */
export function typeDuration(chars: number): number {
  return Math.min(1.2, Math.max(0.6, chars / 320));
}

// Blocks with controls fade in after the typing; typing a form label by label reads as broken.
const SOLID = "button, input, textarea, select, svg, img, canvas, form";

/**
 * Types a beat's copy in by painting the untyped tail transparent through a CSS highlight, so the
 * text never leaves the DOM and assistive tech reads it whole. Resolves at once without the API.
 */
export function typeIn(copy: HTMLElement, signal: AbortSignal): Promise<void> {
  const blocks = [...copy.children] as HTMLElement[];
  const solid = blocks.filter((b) => b.matches(SOLID) || !!b.querySelector(SOLID));
  if (!("highlights" in CSS) || signal.aborted) return Promise.resolve();
  const texts: Text[] = [];
  for (const b of blocks) {
    if (solid.includes(b)) continue;
    const walk = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.nodeValue!.trim()) texts.push(n as Text);
  }
  const ends: number[] = [];
  let total = 0;
  for (const t of texts) ends.push((total += t.length));
  const hl = new Highlight();
  CSS.highlights.set("untyped", hl);
  const caret = document.createElement("span");
  caret.className = "type-caret";
  caret.setAttribute("aria-hidden", "true");
  document.body.append(caret);
  for (const s of solid) s.classList.add("type-wait");
  const dur = typeDuration(total) * 1000;

  return new Promise((resolve) => {
    const t0 = performance.now();
    let raf = 0;
    const finish = () => {
      signal.removeEventListener("abort", finish);
      cancelAnimationFrame(raf);
      if (CSS.highlights.get("untyped") === hl) CSS.highlights.delete("untyped");
      caret.remove();
      for (const s of solid) s.classList.remove("type-wait");
      resolve();
    };
    signal.addEventListener("abort", finish, { once: true });
    const step = () => {
      const k = Math.floor((total * (performance.now() - t0)) / dur);
      if (k >= total || !texts.length) return finish();
      const i = ends.findIndex((e) => e > k);
      const node = texts[i]!;
      const off = k - (i ? ends[i - 1]! : 0);
      const r = new Range();
      r.setStart(node, off);
      r.setEnd(texts.at(-1)!, texts.at(-1)!.length);
      hl.clear();
      hl.add(r);
      const at = new Range();
      at.setStart(node, off);
      at.setEnd(node, Math.min(node.length, off + 1));
      const box = at.getClientRects()[0];
      if (box) caret.style.transform = `translate(${box.left}px, ${box.top}px)`;
      caret.style.height = box ? `${box.height}px` : "0";
      raf = requestAnimationFrame(step);
    };
    step();
  });
}
