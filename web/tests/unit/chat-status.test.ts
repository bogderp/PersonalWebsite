// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parse } from "yaml";
import { initAskStatus } from "../../src/lib/ask-status";

const { status } = parse(readFileSync(resolve(process.cwd(), "../content/example/ask-agent.yaml"), "utf8")) as {
  status: { available: string; site_limit: string; unavailable: string };
};

const open = vi.fn();
vi.mock("../../src/contact/modal", () => ({ openContactModal: (o: unknown) => open(o) }));

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = `<p class="api-status" data-pending data-line-available="${status.available}"
    data-line-site-limit="${status.site_limit}" data-line-unavailable="${status.unavailable}" data-reach="Reach out"><span class="line"></span></p>`;
  el = document.querySelector<HTMLElement>(".api-status")!;
  open.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

const reply = (state: string) => vi.fn().mockResolvedValue(new Response(JSON.stringify({ state, limits: {} })));
const line = () => el.querySelector(".line")!;

describe("initAskStatus", () => {
  it("available, site_limit and unavailable set the matching copy line and clear data-pending", async () => {
    for (const [state, text] of [
      ["available", status.available],
      ["site_limit", status.site_limit],
      ["unavailable", status.unavailable],
    ] as const) {
      el.setAttribute("data-pending", "");
      await initAskStatus(el, reply(state));
      expect(line().textContent).toContain(text);
      expect(el.hasAttribute("data-pending")).toBe(false);
      expect(el.querySelector("a[href='#contact']") !== null).toBe(state !== "available");
    }
  });

  it("a rejected or over-4-second fetch shows the unavailable line", async () => {
    await initAskStatus(el, vi.fn().mockRejectedValue(new Error("down")));
    expect(line().textContent).toContain(status.unavailable);

    vi.useFakeTimers();
    el.setAttribute("data-pending", "");
    const slow = vi.fn(() => new Promise<Response>(() => {}));
    const done = initAskStatus(el, slow as unknown as typeof fetch);
    await vi.advanceTimersByTimeAsync(4000);
    await done;
    expect(line().textContent).toContain(status.unavailable);
    expect(el.hasAttribute("data-pending")).toBe(false);
  });

  it("an unknown state shows the unavailable line", async () => {
    await initAskStatus(el, reply("weird"));
    expect(line().textContent).toContain(status.unavailable);
  });

  it("a non-2xx answer shows the unavailable line", async () => {
    await initAskStatus(el, vi.fn().mockResolvedValue(new Response("x", { status: 502 })));
    expect(line().textContent).toContain(status.unavailable);
  });

  it("the Reach out link opens the modal on click and leaves the default navigation if the import fails", async () => {
    await initAskStatus(el, reply("site_limit"));
    const a = el.querySelector<HTMLAnchorElement>("a[href='#contact']")!;
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true });
    a.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(open).toHaveBeenCalledWith({ source: "chat" }));

    vi.resetModules();
    vi.doMock("../../src/contact/modal", () => {
      throw new Error("chunk failed");
    });
    const fresh = await import("../../src/lib/ask-status");
    el.setAttribute("data-pending", "");
    await fresh.initAskStatus(el, reply("unavailable"));
    el.querySelector("a")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(location.hash).toBe("#contact"));
  });
});
