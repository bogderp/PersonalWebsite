// Calm path: reduced motion, or a page without the particle story. No burst, no game.
export function calmMessage(reduced: boolean): void {
  document.getElementById("konami-note")?.remove();
  const el = document.createElement("div");
  el.id = "konami-note";
  el.className = "konami-note";
  el.setAttribute("role", "status");
  el.setAttribute("aria-live", "polite");
  const p = document.createElement("p");
  p.textContent = reduced
    ? "You found the code. The particle arcade stays off while reduced motion is on."
    : "You found the code. The particle arcade plays on the home page.";
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = "Dismiss";
  b.addEventListener("click", () => el.remove());
  el.append(p, b);
  document.body.append(el);
  setTimeout(() => el.remove(), 9000);
}
