// Progressive enhancement for the contact form: the plain POST (303 back to the page) stays
// the fallback; this only swaps in an in-place send and a status region.
type State = "sent" | "invalid" | "limited" | "offline";

export function enhance(form: HTMLFormElement, fetchFn: typeof fetch = fetch): void {
  const start = performance.now();
  const button = form.querySelector<HTMLButtonElement>("button[type=submit]")!;

  const show = (state: State | null) => {
    for (const el of form.querySelectorAll<HTMLElement>("[data-state]")) {
      el.hidden = el.dataset.state !== state;
    }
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
      for (const el of marked) el.setAttribute("aria-invalid", "true");
      marked[0]?.focus();
      return show("invalid");
    }
    if (res.ok && data.status === "sent") {
      form.reset();
      return show("sent");
    }
    show("offline");
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    for (const el of form.querySelectorAll("[aria-invalid]")) el.removeAttribute("aria-invalid");
    show(null);
    button.disabled = true;
    void send().finally(() => {
      button.disabled = false;
    });
  });
}
