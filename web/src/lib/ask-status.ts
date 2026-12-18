type Line = "available" | "site_limit" | "unavailable";
const ATTR: Record<Line, string> = { available: "lineAvailable", site_limit: "lineSiteLimit", unavailable: "lineUnavailable" };
const SLOW_MS = 4000;

// Never rejects: any failure, slow answer or unknown state is the `unavailable` line.
async function readState(fetchFn: typeof fetch): Promise<Line> {
  const ctl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      ctl.abort();
      reject(new Error("slow"));
    }, SLOW_MS);
  });
  try {
    const res = await Promise.race([fetchFn("/api/chat/status", { signal: ctl.signal, headers: { accept: "application/json" } }), slow]);
    if (!res.ok) return "unavailable";
    const { state } = (await Promise.race([res.json(), slow])) as { state?: string };
    return state === "available" || state === "site_limit" ? state : "unavailable";
  } catch {
    return "unavailable";
  } finally {
    clearTimeout(timer);
  }
}

export async function initAskStatus(el: HTMLElement, fetchFn: typeof fetch = fetch): Promise<void> {
  const state = await readState(fetchFn);
  const target = el.querySelector<HTMLElement>(".line") ?? el;
  target.textContent = el.dataset[ATTR[state]] ?? "";
  if (state !== "available") {
    const a = document.createElement("a");
    a.href = "#contact";
    a.textContent = el.dataset.reach ?? "";
    // The modal is a lazy chunk; if it fails the href still reaches the page's own form.
    a.addEventListener("click", (e) => {
      e.preventDefault();
      import("../contact/modal")
        .then((m) => m.openContactModal({ source: "chat" }))
        .catch(() => {
          location.hash = "#contact";
        });
    });
    target.append(" ", a);
  }
  el.removeAttribute("data-pending");
}
