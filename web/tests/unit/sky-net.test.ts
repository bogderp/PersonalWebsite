import { describe, expect, it } from "vitest";
import { beginExit, createSky, EXIT_CAP_S, EXIT_DIST, EXIT_FADE_E, EXIT_H, newExit, stepExit, type SkyDeps } from "../../src/particles/sky-net";

class FakeWS {
  static all: FakeWS[] = [];
  readyState = 0;
  sent: string[] = [];
  closedWith: number | undefined;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) {
    FakeWS.all.push(this);
  }
  open() {
    this.readyState = 1;
  }
  send(s: string) {
    this.sent.push(s);
  }
  close(code?: number) {
    this.closedWith = code;
    this.readyState = 3;
  }
  recv(m: unknown) {
    this.onmessage?.({ data: typeof m === "string" ? m : JSON.stringify(m) });
  }
  drop(code: number) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

const OWN = { e: 10.04, n: 20.06, h: 100, hdg: 45.123, bank: 1, tilt: 2 };

function rig(probe: unknown = { v: 1, open: true }, extra: Partial<SkyDeps> = {}) {
  FakeWS.all = [];
  let t = 0;
  const fetches: string[] = [];
  const deps: SkyDeps = {
    WebSocket: FakeWS as unknown as typeof WebSocket,
    fetch: (async (u: string) => {
      fetches.push(u);
      if (probe === "throw") throw new Error("down");
      return { ok: probe !== "500", json: async () => probe } as Response;
    }) as unknown as typeof fetch,
    base: "http://x.test",
    now: () => t,
    hidden: () => false,
    ...extra,
  };
  const sky = createSky(deps);
  const tick = async (ms: number, watching: boolean, own: typeof OWN | null = null, step = 16) => {
    const end = t + ms;
    while (t < end) {
      t += step;
      sky.update(t, watching, own);
      await Promise.resolve();
    }
  };
  const sock = () => FakeWS.all[FakeWS.all.length - 1]!;
  const connect = async () => {
    await tick(100, true);
    await tick(800, true);
    sock().open();
    sock().recv({ t: "hi", v: 1, id: 7, hz: 10 });
  };
  return { sky, tick, sock, connect, fetches, now: () => t, set: (v: number) => (t = v) };
}

const snap = (ts: number, peers: number[][], role = "view", g = 1) => ({ t: "snap", ts, g, role, peers });

describe("sky-net", () => {
  it("opens no socket while nothing is watching", async () => {
    const r = rig();
    await r.tick(3000, false);
    expect(FakeWS.all).toHaveLength(0);
    expect(r.fetches).toHaveLength(0);
  });

  it("connects only after 600 ms of watching, to /api/sky/ws", async () => {
    const r = rig();
    await r.tick(400, true);
    expect(FakeWS.all).toHaveLength(0);
    await r.tick(500, true);
    expect(FakeWS.all).toHaveLength(1);
    expect(r.sock().url).toBe("ws://x.test/api/sky/ws");
    expect(r.fetches).toEqual(["http://x.test/api/sky"]);
  });

  it.each([["throw"], ["500"], [{ v: 1, open: false }], [{ v: 2, open: true }]])("never constructs a WebSocket when the probe fails (%j)", async (p) => {
    const r = rig(p);
    await r.tick(5000, true);
    expect(FakeWS.all).toHaveLength(0);
    expect(r.fetches).toHaveLength(1);
    expect(r.sky.state().role).toBe("off");
  });

  it("sends poses at most 10 per second, rounded to 0.1", async () => {
    const r = rig();
    await r.connect();
    const s = r.sock();
    s.sent.length = 0;
    await r.tick(1000, true, OWN);
    const poses = s.sent.map((x) => JSON.parse(x)).filter((m) => m.t === "pose");
    expect(poses.length).toBeGreaterThan(5);
    expect(poses.length).toBeLessThanOrEqual(10);
    expect(poses[0].p).toEqual([10, 20.1, 100, 45.1, 1, 2]);
    expect(s.sent.every((x) => x.length <= 256)).toBe(true);
  });

  it("sends land once when own goes null, then pings every 15 s", async () => {
    const r = rig();
    await r.connect();
    const s = r.sock();
    await r.tick(500, true, OWN);
    s.sent.length = 0;
    await r.tick(2000, true, null);
    expect(s.sent.map((x) => JSON.parse(x).t)).toEqual(["land"]);
    s.sent.length = 0;
    await r.tick(14000, true, null);
    expect(s.sent.map((x) => JSON.parse(x).t)).toEqual(["ping"]);
  });

  it("interpolates the midpoint 150 ms behind, wrapping heading the short way", async () => {
    const r = rig();
    await r.connect();
    const s = r.sock();
    r.set(1000);
    s.recv(snap(1000, [[3, 0, 0, 100, 170, 0, 0]]));
    r.set(1100);
    s.recv(snap(1100, [[3, 100, 0, 100, -170, 10, 0]]));
    // offset = 0; render time = now - 150, so now = 1200 renders t = 1050.
    const peers = r.sky.update(1200, true, null);
    const p = peers[0]!;
    expect(p.id).toBe(3);
    expect(p.e).toBeCloseTo(50, 3);
    expect(p.bank).toBeCloseTo(5, 3);
    expect(Math.abs(p.hdg)).toBeCloseTo(180, 3);
  });

  it("holds the last pose after 250 ms of extrapolation", async () => {
    const r = rig();
    await r.connect();
    const s = r.sock();
    r.set(1000);
    s.recv(snap(1000, [[3, 0, 0, 100, 0, 0, 0]]));
    r.set(1100);
    s.recv(snap(1100, [[3, 10, 0, 100, 0, 0, 0]]));
    expect(r.sky.update(1300, true, null)[0]!.e).toBeCloseTo(15, 3);
    expect(r.sky.update(1500, true, null)[0]!.e).toBeCloseTo(35, 3);
    expect(r.sky.update(3000, true, null)[0]!.e).toBeCloseTo(35, 3);
  });

  it("flies a departed peer off east over the lake: never losing height over the city, then frees the slot", async () => {
    const r = rig();
    await r.connect();
    const s = r.sock();
    r.set(1000);
    s.recv(snap(1000, [[3, 0, 0, 150, 270, 0, 0]]));
    await r.tick(1000, true);
    expect(r.sky.update(r.now() + 16, true, null)[0]!.vis).toBeGreaterThan(0.95);
    s.recv(snap(r.now(), []));
    let prevH = 150;
    let maxH = 0;
    let freed = false;
    let sawEast = false;
    let ticks = 0;
    for (let i = 0; i < 6000 && !freed; i++) {
      ticks++;
      await r.tick(16, true);
      const p = r.sky.update(r.now() + 1, true, null)[0];
      if (!p) {
        freed = true;
        break;
      }
      if (p.e > -1483 && p.e < 2425 && p.n > -3048 && p.n < 1899) expect(p.h).toBeGreaterThanOrEqual(prevH - 1e-6);
      if (p.vis < 0.9) {
        expect(p.h).toBeGreaterThan(450);
        expect(p.e).toBeGreaterThan(0);
        sawEast = true;
      }
      prevH = p.h;
      maxH = Math.max(maxH, p.h);
    }
    expect(sawEast).toBe(true);
    expect(freed).toBe(true);
    expect(ticks * 16).toBeLessThan(EXIT_CAP_S * 1000 + 6000);
    expect(maxH).toBeGreaterThan(450);
    // The freed slot takes a new pilot.
    s.recv(snap(r.now() + 10, [[9, 1, 1, 100, 0, 0, 0]]));
    expect(r.sky.update(r.now() + 30, true, null)[0]!.id).toBe(9);
  });

  it("keeps a peer in its slot while others come and go, and caps at three", async () => {
    const r = rig();
    await r.connect();
    const s = r.sock();
    r.set(1000);
    s.recv(snap(1000, [[3, 0, 0, 100, 0, 0, 0], [4, 1, 1, 100, 0, 0, 0], [5, 3, 3, 100, 0, 0, 0]]));
    await r.tick(200, true);
    s.recv(snap(r.now(), [[3, 0, 0, 100, 0, 0, 0], [4, 1, 1, 100, 0, 0, 0], [5, 3, 3, 100, 0, 0, 0], [9, 2, 2, 100, 0, 0, 0]]));
    let o = r.sky.update(r.now() + 16, true, null);
    expect(o.length).toBe(3);
    expect(o.map((p) => p!.id)).toEqual([3, 4, 5]);
    s.recv(snap(r.now() + 100, [[4, 1, 1, 100, 0, 0, 0]]));
    o = r.sky.update(r.now() + 120, true, null);
    expect(o[1]!.id).toBe(4);
    expect(o[0]!.id).toBe(3);
  });

  it("fades peers in place when we switch groups instead of flying them off", async () => {
    const r = rig();
    await r.connect();
    const s = r.sock();
    r.set(1000);
    for (let i = 0; i < 5; i++) {
      s.recv(snap(r.now(), [[3, 0, 0, 150, 270, 0, 0]], "view", 1));
      await r.tick(100, true);
    }
    s.recv(snap(r.now(), [], "view", 2));
    await r.tick(2000, true);
    const o = r.sky.update(r.now() + 16, true, null);
    expect(o[0]).toBeNull();
  });

  it("survives garbage frames", async () => {
    const r = rig();
    await r.connect();
    const s = r.sock();
    const junk: unknown[] = ["", "{", "null", "[]", "3", '{"t":"snap"}', { t: "snap", ts: "x", peers: [] }, { t: "snap", ts: 1, peers: "no" }, { t: "snap", ts: 1, g: 1, peers: [null, [1], [1, "a", 2, 3, 4, 5, 6], [1, NaN, 2, 3, 4, 5, 6], {}] }, { t: "hi", id: "q" }, { t: "zzz" }];
    for (const j of junk) expect(() => s.recv(j)).not.toThrow();
    s.onmessage?.({ data: new ArrayBuffer(4) });
    s.onmessage?.({ data: undefined });
    expect(() => r.sky.update(r.now() + 16, true, null)).not.toThrow();
    expect(r.sky.update(r.now() + 32, true, null).every((p) => p === null)).toBe(true);
  });

  it("update never throws even when the socket does", async () => {
    const r = rig();
    await r.connect();
    r.sock().send = () => {
      throw new Error("boom");
    };
    expect(() => r.sky.update(r.now() + 200, true, OWN)).not.toThrow();
  });

  it("reports role, group and id from the server", async () => {
    const r = rig();
    await r.connect();
    r.sock().recv(snap(1, [], "pilot", 4));
    expect(r.sky.state()).toEqual({ role: "pilot", id: 7, group: 4 });
  });

  it.each([4001, 4002, 4004])("close %i turns the client off with no retry", async (code) => {
    const r = rig();
    await r.connect();
    r.sock().drop(code);
    await r.tick(30000, true);
    expect(FakeWS.all).toHaveLength(1);
    expect(r.sky.state().role).toBe("off");
  });

  it("retries after 2 s and 8 s, then gives up", async () => {
    const r = rig();
    await r.connect();
    r.sock().drop(1006);
    await r.tick(1500, true);
    expect(FakeWS.all).toHaveLength(1);
    await r.tick(700, true);
    expect(FakeWS.all).toHaveLength(2);
    r.sock().drop(1006);
    await r.tick(7000, true);
    expect(FakeWS.all).toHaveLength(2);
    await r.tick(1500, true);
    expect(FakeWS.all).toHaveLength(3);
    r.sock().drop(1006);
    await r.tick(60000, true);
    expect(FakeWS.all).toHaveLength(3);
  });

  it("hangs up after 5 s of not watching and when the tab stays hidden", async () => {
    const r = rig();
    await r.connect();
    await r.tick(4000, false);
    expect(r.sock().closedWith).toBeUndefined();
    await r.tick(1500, false);
    expect(r.sock().closedWith).toBe(1000);

    let hid = false;
    const h = rig(undefined, { hidden: () => hid });
    await h.connect();
    hid = true;
    await h.tick(6000, true);
    expect(h.sock().closedWith).toBe(1000);
    hid = false;
    await h.tick(1000, true);
    expect(FakeWS.all).toHaveLength(2);
  });

  it("destroy closes the socket and stops further work", async () => {
    const r = rig();
    await r.connect();
    const s = r.sock();
    r.sky.destroy();
    expect(s.closedWith).toBe(1000);
    await r.tick(5000, true, OWN);
    expect(FakeWS.all).toHaveLength(1);
  });

  it("survives a WebSocket constructor that throws", async () => {
    const r = rig(undefined, {
      WebSocket: class {
        constructor() {
          throw new Error("blocked");
        }
      } as unknown as typeof WebSocket,
    });
    await r.tick(30000, true);
    expect(r.sky.state().role).toBe("off");
  });
});

const crashMsg = (ts: number, ids: [number, number], edge: string[] = ["w", "n"]) => ({ t: "crash", ts, ids, at: [10, 20, 100], edge });

describe("sky-net crashes", () => {
  it("tells the own crash callback its own edge, whichever slot it is", async () => {
    const r = rig();
    const got: unknown[] = [];
    r.sky.onCrash((c) => got.push(c));
    await r.connect();
    r.sock().recv(crashMsg(1000, [7, 3], ["w", "n"]));
    r.sock().recv(crashMsg(2000, [3, 7], ["w", "s"]));
    expect(got).toEqual([
      { edge: "w", at: [10, 20, 100] },
      { edge: "s", at: [10, 20, 100] },
    ]);
  });

  it("ignores malformed crashes and ones that don't name us", async () => {
    const r = rig();
    const got: unknown[] = [];
    r.sky.onCrash((c) => got.push(c));
    await r.connect();
    const s = r.sock();
    s.recv(crashMsg(1000, [3, 4]));
    s.recv(crashMsg(1000, [7, 3], ["x", "n"]));
    s.recv({ t: "crash", ts: 1000, ids: [7], at: [0, 0, 0], edge: ["n"] });
    s.recv({ t: "crash", ts: "now", ids: [7, 3], at: [0, 0, 0], edge: ["n", "s"] });
    expect(got).toEqual([]);
  });

  it("sends no pose and no land while down, then resumes with poses", async () => {
    const r = rig();
    await r.connect();
    const s = r.sock();
    await r.tick(500, true, OWN);
    s.recv(crashMsg(r.now(), [7, 3]));
    s.sent.length = 0;
    await r.tick(2400, true, null);
    expect(s.sent).toEqual([]);
    await r.tick(500, true, OWN);
    expect(s.sent.map((x) => JSON.parse(x).t)).toContain("pose");
  });

  it("still lands once the down window passes with no craft", async () => {
    const r = rig();
    await r.connect();
    const s = r.sock();
    await r.tick(500, true, OWN);
    s.recv(crashMsg(r.now(), [7, 3]));
    s.sent.length = 0;
    await r.tick(3000, true, null);
    expect(s.sent.map((x) => JSON.parse(x).t)).toEqual(["land"]);
  });

  it("ramps a peer's boom 0..1 over 0.6 s from its delayed copy, holding the last pose, then frees the slot", async () => {
    const r = rig();
    await r.connect();
    const s = r.sock();
    r.set(1000);
    s.recv(snap(1000, [[3, 100, 0, 100, 0, 0, 0]]));
    r.set(1100);
    s.recv(snap(1100, [[3, 150, 0, 100, 0, 0, 0]]));
    for (let t = 1116; t <= 1216; t += 16) r.sky.update(t, true, null);
    expect(r.sky.update(1220, true, null)[0]!.boom).toBe(0);
    s.recv(crashMsg(1100, [3, 4]));
    // Server time 1100 shows at 1250 on this clock (offset 0, delay 150).
    s.recv(snap(1200, []));
    let t = 1220;
    const at = (ms: number) => {
      while (t < ms) r.sky.update((t += 10), true, null);
      return r.sky.update(ms, true, null)[0];
    };
    expect(at(1240)!.boom).toBe(0);
    const mid = at(1550)!;
    expect(mid.boom).toBeGreaterThan(0.2);
    expect(mid.boom).toBeLessThan(0.9);
    expect(mid.vis).toBeGreaterThan(0.95);
    expect(mid.e).toBeCloseTo(150, 0);
    expect(at(1900)).toBeNull();
    expect(r.sky.update(1910, true, null)[1]).toBeNull();
  });

  it("a peer resuming after its crash gets a fresh slot with boom 0", async () => {
    const r = rig();
    await r.connect();
    const s = r.sock();
    r.set(1000);
    s.recv(snap(1000, [[3, 100, 0, 100, 0, 0, 0]]));
    s.recv(crashMsg(1000, [3, 4]));
    for (let t = 1000; t < 2200; t += 20) r.sky.update(t, true, null);
    r.set(3600);
    s.recv(snap(3600, [[3, 900, 0, 100, 0, 0, 0]]));
    const p = r.sky.update(3620, true, null)[0]!;
    expect(p.id).toBe(3);
    expect(p.boom).toBe(0);
    expect(p.vis).toBeLessThan(0.6);
  });
});

describe("sky-net exit path", () => {
  const fly = (e: number, n: number, h: number, hdg: number, speed: number, secs: number) => {
    const x = beginExit(newExit(), { e, n, h, hdg, bank: 0, tilt: 0 }, speed);
    const log: { e: number; h: number; hdg: number; bank: number; dist: number }[] = [];
    for (let t = 0; t < secs; t += 1 / 60) {
      stepExit(x, 1 / 60);
      log.push({ e: x.e, h: x.h, hdg: x.hdg, bank: x.bank, dist: x.dist });
    }
    return { x, log };
  };

  it("is above 450 m when the fade line is reached and turns east", () => {
    const { x, log } = fly(0, 0, 150, 270, 40, 40);
    for (let i = 1; i < log.length; i++) expect(log[i]!.h).toBeGreaterThanOrEqual(log[i - 1]!.h);
    const fade = log.find((l) => l.e > EXIT_FADE_E || l.dist > EXIT_DIST)!;
    expect(fade.h).toBeGreaterThan(450);
    expect(fade.e).toBeGreaterThan(2425);
    expect(Math.max(...log.map((l) => l.h - 0))).toBeLessThanOrEqual(EXIT_H + 5);
    expect(Math.abs(x.hdg - 90)).toBeLessThan(1);
    expect(Math.max(...log.map((l) => Math.abs(l.bank)))).toBeGreaterThan(5);
    expect(x.tilt).toBeGreaterThan(5);
    expect(x.h).toBeLessThanOrEqual(EXIT_H + 5);
  });

  it("never descends from a start above the towers", () => {
    const { log } = fly(500, 0, 600, 0, 50, 5);
    expect(Math.min(...log.map((l) => l.h))).toBeGreaterThanOrEqual(600);
  });

  it("a peer far out west is still freed within cap plus fade", async () => {
    const r = rig();
    await r.connect();
    const s = r.sock();
    r.set(1000);
    s.recv(snap(1000, [[3, -90000, 0, 150, 270, 0, 0]]));
    await r.tick(1000, true);
    s.recv(snap(r.now(), []));
    await r.tick(10000, true);
    expect(r.sky.update(r.now() + 1, true, null)[0]).not.toBeNull();
    await r.tick(26000, true);
    expect(r.sky.update(r.now() + 1, true, null)[0]).toBeNull();
  });

  it("an id that reappears mid-exit goes back to normal tracking", async () => {
    const r = rig();
    await r.connect();
    const s = r.sock();
    r.set(1000);
    s.recv(snap(1000, [[3, 0, 0, 150, 270, 0, 0]]));
    await r.tick(1000, true);
    s.recv(snap(r.now(), []));
    await r.tick(3000, true);
    expect(r.sky.update(r.now() + 1, true, null)[0]!.h).toBeGreaterThan(150);
    s.recv(snap(r.now() + 5, [[3, 40, 0, 150, 0, 0, 0]]));
    s.recv(snap(r.now() + 105, [[3, 40, 0, 150, 0, 0, 0]]));
    await r.tick(600, true);
    const p = r.sky.update(r.now() + 1, true, null)[0]!;
    expect(p.h).toBeCloseTo(150, 3);
    expect(p.e).toBeCloseTo(40, 3);
    s.recv(snap(r.now() + 5, []));
    await r.tick(200, true);
    expect(r.sky.update(r.now() + 1, true, null)[0]!.vis).toBeGreaterThan(0.95);
  });

  it("a new pilot takes the exiting slot when every slot is busy", async () => {
    const r = rig();
    await r.connect();
    const s = r.sock();
    r.set(1000);
    s.recv(snap(1000, [[3, 0, 0, 150, 270, 0, 0], [4, 1, 1, 100, 0, 0, 0], [5, 3, 3, 100, 0, 0, 0]]));
    await r.tick(1000, true);
    s.recv(snap(r.now(), [[4, 1, 1, 100, 0, 0, 0], [5, 3, 3, 100, 0, 0, 0]]));
    await r.tick(500, true);
    s.recv(snap(r.now() + 5, [[4, 1, 1, 100, 0, 0, 0], [5, 3, 3, 100, 0, 0, 0], [9, 2, 2, 100, 0, 0, 0]]));
    await r.tick(500, true);
    const o = r.sky.update(r.now() + 1, true, null);
    expect(o.map((p) => p!.id).sort()).toEqual([4, 5, 9]);
  });

  it("a crash mid-exit booms at the current exit pose, not the old one", async () => {
    const r = rig();
    await r.connect();
    const s = r.sock();
    r.set(1000);
    s.recv(snap(1000, [[3, 0, 0, 150, 270, 0, 0]]));
    await r.tick(1000, true);
    s.recv(snap(r.now(), []));
    await r.tick(3000, true);
    const before = { ...r.sky.update(r.now() + 1, true, null)[0]! };
    expect(before.h).toBeGreaterThan(200);
    s.recv(crashMsg(r.now(), [3, 4]));
    await r.tick(300, true);
    const a = { ...r.sky.update(r.now() + 1, true, null)[0]! };
    await r.tick(200, true);
    const b = r.sky.update(r.now() + 1, true, null)[0]!;
    expect(a.h).toBeGreaterThan(before.h - 1);
    expect(b.e).toBeCloseTo(a.e, 3);
    expect(b.h).toBeCloseTo(a.h, 3);
    expect(b.boom).toBeGreaterThan(0);
  });

  it("a crashed peer scatters in place instead of flying off", async () => {
    const r = rig();
    await r.connect();
    const s = r.sock();
    r.set(1000);
    s.recv(snap(1000, [[3, 100, 0, 150, 0, 0, 0]]));
    s.recv(crashMsg(1000, [3, 4]));
    s.recv(snap(1100, []));
    let t = 1100;
    while (t < 1500) r.sky.update((t += 10), true, null);
    const p = r.sky.update(1520, true, null)[0]!;
    expect(p.e).toBeCloseTo(100, 0);
    expect(p.h).toBeCloseTo(150, 0);
  });
});
