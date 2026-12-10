// Progressive enhancement for the contact form: the plain POST (303 back to the page) stays
// the fallback; this only swaps in an in-place send and a status region.
type State = "sent" | "invalid" | "limited" | "offline";

export function enhance(form: HTMLFormElement, fetchFn: typeof fetch = fetch): void {
  const start = performance.now();
  const button = form.querySelector<HTMLButtonElement>("button[type=submit]")!;

  const region = form.querySelector<HTMLElement>("[data-status]")!;
  let busy = false;

  // Text is written into the persistent live region; un-hiding static nodes announces unreliably.
  const show = (state: State | null) => {
    region.replaceChildren();
    const tpl = state && form.querySelector<HTMLTemplateElement>(`template[data-state="${state}"]`);
    if (tpl) region.append(tpl.content.cloneNode(true));
  };

  async function send(): Promise<void> {
    const elapsed = Math.round(performance.now() - start);
    form.querySelector<HTMLInputElement>("[name=elapsed]")!.value = String(elapsed);
    const body: Record<string, string | number> = {};
    for (const [key, value] of new FormData(form)) if (typeof value === "string") body[key] = value;
    body.elapsed = elapsed;

    let res: Response;
    let data: { status?: string; fields?: string[] };
    try {
      res = await fetchFn(form.getAttribute("action")!, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(body),
      });
      data = await res.json();
    } catch {
      return show("offline");
    }

    if (res.status === 429) return show("limited");
    if (res.status === 422 && Array.isArray(data.fields)) {
      const marked = data.fields
        .map((name) => form.querySelector<HTMLElement>(`[name="${name}"]`))
        .filter((el): el is HTMLElement => !!el && el.getAttribute("type") !== "hidden");
      for (const el of marked) {
        el.setAttribute("aria-invalid", "true");
        el.setAttribute("aria-describedby", region.id);
      }
      show("invalid");
      // After a tick so the status is queued before focus moves.
      setTimeout(() => marked[0]?.focus(), 0);
      return;
    }
    if (res.ok && data.status === "sent") {
      form.reset();
      return show("sent");
    }
    show("offline");
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (busy) return;
    for (const el of form.querySelectorAll("[aria-invalid]")) {
      el.removeAttribute("aria-invalid");
      el.removeAttribute("aria-describedby");
    }
    show(null);
    busy = true;
    // aria-disabled, not disabled: the button keeps keyboard focus while sending.
    button.setAttribute("aria-disabled", "true");
    void send().finally(() => {
      busy = false;
      button.removeAttribute("aria-disabled");
    });
  });
}
