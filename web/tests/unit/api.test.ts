import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, getStatus } from "../../src/lib/api";

afterEach(() => vi.unstubAllGlobals());

const body = {
  status: "ok",
  version: "dev",
  env: "local",
  started_at: "2026-01-01T00:00:00Z",
  uptime_seconds: 1,
};

describe("getStatus", () => {
  it("requests the relative path and returns the parsed body", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body)));
    vi.stubGlobal("fetch", fetchMock);
    expect(await getStatus()).toEqual(body);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/status");
  });

  it("throws ApiError with the status code on a non-2xx", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("bad", { status: 502 })));
    const err = await getStatus().catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(502);
  });
});
