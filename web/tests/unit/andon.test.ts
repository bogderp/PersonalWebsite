import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { classify, startPolling, type AndonState } from "../../src/lib/andon";

const okBody = JSON.stringify({
  status: "ok",
  version: "dev",
  env: "local",
  started_at: "2026-01-01T00:00:00Z",
  uptime_seconds: 1,
});
const okResponse = () => new Response(okBody);

class FakeDocument extends EventTarget {
  visibilityState: "visible" | "hidden" = "visible";
  get hidden() {
    return this.visibilityState === "hidden";
  }
  setVisibility(v: "visible" | "hidden") {
    this.visibilityState = v;
    this.dispatchEvent(new Event("visibilitychange"));
  }
}

let doc: FakeDocument;
beforeEach(() => {
  vi.useFakeTimers();
  doc = new FakeDocument();
  vi.stubGlobal("document", doc);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("classify", () => {
  it.each([
    [0, "green"],
    [799, "green"],
    [800, "amber"],
    [3999, "amber"],
    [null, "red"],
  ] as const)("classify(%s) is %s", (ms, expected) => {
    expect(classify(ms)).toBe(expected);
  });
});

describe("startPolling", () => {
  it("reports green when the API answers quickly", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse()));
    const states: AndonState[] = [];
    const stop = startPolling((s) => states.push(s));
    await vi.advanceTimersByTimeAsync(0);
    expect(states).toEqual(["green"]);
    stop();
  });

  it("reports red when the request exceeds the timeout", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    const states: AndonState[] = [];
    const stop = startPolling((s) => states.push(s));
    await vi.advanceTimersByTimeAsync(3999);
    expect(states).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(states).toEqual(["red"]);
    stop();
  });

  it("reports red on a 502", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 502 })));
    const states: AndonState[] = [];
    const stop = startPolling((s) => states.push(s));
    await vi.advanceTimersByTimeAsync(0);
    expect(states).toEqual(["red"]);
    stop();
  });

  it("reports red when the body is not JSON", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>oops</html>")));
    const states: AndonState[] = [];
    const stop = startPolling((s) => states.push(s));
    await vi.advanceTimersByTimeAsync(0);
    expect(states).toEqual(["red"]);
    stop();
  });

  it("does not start a second request while one is in flight", async () => {
    const fetchMock = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal("fetch", fetchMock);
    const stop = startPolling(() => {}, { intervalMs: 1000, timeoutMs: 10_000 });
    await vi.advanceTimersByTimeAsync(3000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    stop();
  });

  it("stops polling after stop() is called", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => okResponse());
    vi.stubGlobal("fetch", fetchMock);
    const stop = startPolling(() => {}, { intervalMs: 1000 });
    await vi.advanceTimersByTimeAsync(2500);
    const calls = fetchMock.mock.calls.length;
    expect(calls).toBe(3);
    stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(fetchMock).toHaveBeenCalledTimes(calls);
  });

  it("pauses while the document is hidden and polls once on return", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => okResponse());
    vi.stubGlobal("fetch", fetchMock);
    const stop = startPolling(() => {}, { intervalMs: 1000 });
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    doc.setVisibility("hidden");
    await vi.advanceTimersByTimeAsync(5000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    doc.setVisibility("visible");
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    stop();
  });

  it("turns red on a 200 whose body is not ok", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "degraded" }))));
    const states: AndonState[] = [];
    const stop = startPolling((s) => states.push(s));
    await vi.advanceTimersByTimeAsync(0);
    expect(states).toEqual(["red"]);
    stop();
  });

  it("does not poll on visibility right after an interval poll", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => okResponse());
    vi.stubGlobal("fetch", fetchMock);
    const stop = startPolling(() => {}, { intervalMs: 30_000 });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1000);
    doc.setVisibility("visible");
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    stop();
  });
});
