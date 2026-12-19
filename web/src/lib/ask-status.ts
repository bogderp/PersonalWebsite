type Line = "available" | "visitor_limit" | "site_limit" | "unavailable";
const ATTR: Record<Line, string> = {
  available: "lineAvailable",
  visitor_limit: "lineVisitorLimit",
  site_limit: "lineSiteLimit",
  unavailable: "lineUnavailable",
};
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
    return state === "available" || state === "site_limit" || state === "visitor_limit" ? state : "unavailable";
  } catch {
    return "unavailable";
  } finally {
    clearTimeout(timer);
  }
}

function reachLink(label: string): HTMLAnchorElement {
  const a = document.createElement("a");
  a.href = "#contact";
  a.textContent = label;
  // The modal is a lazy chunk; if it fails the href still reaches the page's own form.
  a.addEventListener("click", (e) => {
    e.preventDefault();
    import("../contact/modal")
      .then((m) => m.openContactModal({ source: "chat" }))
      .catch(() => {
        location.hash = "#contact";
      });
  });
  return a;
}

export async function initAskStatus(el: HTMLElement, fetchFn: typeof fetch = fetch): Promise<void> {
  const state = await readState(fetchFn);
  const target = el.querySelector<HTMLElement>(".line") ?? el;
  const text = el.dataset[ATTR[state]] ?? "";
  el.dataset.state = state;
  target.textContent = "";
  if (state === "visitor_limit") {
    // The words "reach out" in the owner's copy are the link.
    const at = text.search(/reach out/i);
    if (at < 0) target.append(text);
    else target.append(text.slice(0, at), reachLink(text.slice(at, at + 9)), text.slice(at + 9));
  } else {
    target.append(text);
    if (state === "site_limit") target.append(" ", reachLink(el.dataset.reach ?? ""));
  }
  el.removeAttribute("data-pending");
}
