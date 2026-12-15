import { describe, expect, it } from "vitest";
import {
  CODA_AT,
  FINALE_AT,
  FW_SLOTS,
  KINDS,
  SHOW_LEAD_S,
  SHOW_PERIOD_S,
  forcedClock,
  packSlots,
  shell,
  shellEnd,
  showAt,
  showScript,
  soloScript,
  type Shell,
} from "../../src/particles/fireworks";
import { mulberry } from "../../src/particles/rand";

const wall: { anchor: number } = { anchor: 0 };

describe("show schedule", () => {
  it("starts a programme every 8 minutes on the wall clock, numbered by period", () => {
    expect(SHOW_PERIOD_S).toBe(480);
    for (const n of [0, 1, 7, 3_700_000]) {
      const s = showAt(n * 480 + 1, wall);
      expect(s.n).toBe(n);
      expect(s.t).toBeCloseTo(1, 6);
      expect(s.phase).toBe("open");
    }
  });

  it("never leaves more than 3 s of empty sky, inside a period or across the boundary", () => {
    const P = SHOW_PERIOD_S;
    for (let n = 0; n < 300; n++) {
      const iv = [...showScript(n).map((s) => [s.t, shellEnd(s)] as const)].sort((a, b) => a[0] - b[0]);
      let covered = iv[0]![1];
      for (const [t0, t1] of iv) {
        expect(t0 - covered, `show ${n} gap before ${t0.toFixed(1)}`).toBeLessThanOrEqual(3);
        covered = Math.max(covered, t1);
      }
      expect(covered, `show ${n} burns out inside its period`).toBeLessThanOrEqual(P);
      expect(P - covered + showScript(n + 1)[0]!.t, `boundary after show ${n}`).toBeLessThanOrEqual(3);
    }
  });

  it("builds to exactly one finale per period", () => {
    let finales = 0;
    let prev = "";
    for (let t = 0; t < 5 * SHOW_PERIOD_S; t += 0.5) {
      const ph = showAt(t, wall).phase;
      if (ph === "finale" && prev !== "finale") finales++;
      prev = ph;
    }
    expect(finales).toBe(5);
  });

  it("is 'soon' only in a forced show's lead", () => {
    expect(showAt(-5, wall).phase).toBe("soon");
    expect(showAt(SHOW_PERIOD_S * 6 - 1, wall).phase).toBe("middle");
  });

  it("plays nothing when off", () => {
    for (const t of [0, 40, 1000]) expect(showAt(t, { anchor: 5, off: true }).phase).toBe("idle");
  });

  it("runs 60 to 90 s up to the coda: open, middle, a 10 to 15 s finale, then a coda", () => {
    const at = (t: number) => showAt(480 * 9 + t, wall);
    expect(at(5).phase).toBe("open");
    expect(at(30).phase).toBe("middle");
    expect(at(FINALE_AT + 1).phase).toBe("finale");
    expect(at(CODA_AT + 1).phase).toBe("coda");
    expect(CODA_AT - FINALE_AT).toBeGreaterThanOrEqual(10);
    expect(CODA_AT - FINALE_AT).toBeLessThanOrEqual(15);
    const end = at(0).end;
    expect(end).toBeGreaterThanOrEqual(60);
    expect(end).toBeLessThanOrEqual(90);
    expect(at(end + 0.5).phase).toBe("middle");
  });

  it("forces a show to start one lead from now, or into its finale", () => {
    const now = 1234.5;
    const c = forcedClock("now", now)!;
    expect(showAt(now, c).phase).toBe("soon");
    expect(showAt(now + SHOW_LEAD_S, c).t).toBeCloseTo(0, 6);
    expect(showAt(now + SHOW_LEAD_S + SHOW_PERIOD_S, c).phase).toBe("open");
    const f = forcedClock("finale", now)!;
    const s = showAt(now, f);
    expect(s.phase).toBe("middle");
    expect(FINALE_AT - s.t).toBeGreaterThan(SHOW_LEAD_S);
    expect(FINALE_AT - s.t).toBeLessThan(SHOW_LEAD_S + 8);
    expect(forcedClock("willow", now)!.solo).toBe("willow");
    expect(forcedClock(null, now)).toBeNull();
    expect(forcedClock("bogus", now)).toBeNull();
  });

  it("a live (Studio) force anchors at now: first shell at t=0, finale straight in", () => {
    const now = 1234.5;
    expect(showAt(now, forcedClock("now", now, 0)!).t).toBeCloseTo(0, 6);
    expect(showAt(now, forcedClock("peony", now, 0)!)).toMatchObject({ phase: "open" });
    expect(showAt(now, forcedClock("finale", now, 0)!).phase).toBe("finale");
    expect(forcedClock("peony", now, 0)!.solo).toBe("peony");
  });
});

describe("show script", () => {
  const script = showScript(42);
  const inWin = (a: number, b: number) => script.filter((s) => s.t >= a && s.t < b);

  it("is deterministic per show and differs between shows", () => {
    expect(showScript(42)).toEqual(script);
    expect(showScript(43)).not.toEqual(script);
  });

  it("opens with a few volleys, varies the middle, and peaks in the finale", () => {
    const open = inWin(0, 13);
    expect(open.length).toBeGreaterThanOrEqual(4);
    expect(open[0]!.t).toBeLessThan(1);
    const mid = inWin(13, FINALE_AT);
    expect(new Set(mid.map((s) => s.kind)).size).toBe(KINDS.length);
    const fin = inWin(FINALE_AT, CODA_AT);
    const rate = (xs: Shell[], span: number) => xs.length / span;
    expect(rate(fin, CODA_AT - FINALE_AT)).toBeGreaterThan(rate(mid, FINALE_AT - 13) * 2.5);
    expect(new Set(fin.map((s) => s.kind)).size).toBeGreaterThanOrEqual(5);
    // Across the whole width: the finale uses most launch slots.
    expect(new Set(fin.map((s) => s.slot)).size).toBeGreaterThanOrEqual(FW_SLOTS - 4);
  });

  it("ends on hanging willows or brocades after the finale", () => {
    const coda = inWin(CODA_AT, CODA_AT + 2);
    expect(coda.length).toBeGreaterThanOrEqual(2);
    for (const s of coda) expect(["willow", "brocade"]).toContain(s.kind);
  });

  it("never puts two live shells on one slot", () => {
    for (let n = 0; n < 20; n++) {
      const sc = showScript(n);
      for (let k = 0; k < FW_SLOTS; k++) {
        const on = sc.filter((s) => s.slot === k).sort((a, b) => a.t - b.t);
        for (let i = 1; i < on.length; i++) expect(on[i]!.t).toBeGreaterThanOrEqual(shellEnd(on[i - 1]!));
      }
      for (const s of sc) {
        expect(s.slot).toBeGreaterThanOrEqual(0);
        expect(s.slot).toBeLessThan(FW_SLOTS);
      }
    }
  });

  it("plays one kind on repeat for review", () => {
    const solo = soloScript("crossette");
    expect(solo.length).toBeGreaterThan(5);
    for (const s of solo) expect(s.kind).toBe("crossette");
  });
});

describe("shells", () => {
  it("builds every kind well formed, bounded and deterministic per seed", () => {
    for (const kind of KINDS) {
      for (let seed = 1; seed <= 30; seed++) {
        for (const finale of [false, true]) {
          const a = shell(kind, mulberry(seed), finale);
          expect(shell(kind, mulberry(seed), finale)).toEqual(a);
          expect(a.kind).toBe(kind);
          for (const v of [a.rise, a.height, a.speed, a.drag, a.grav, a.life, a.trail, a.seed]) expect(Number.isFinite(v)).toBe(true);
          expect(a.rise).toBeGreaterThan(0.8);
          expect(a.rise).toBeLessThan(3);
          expect(a.height).toBeGreaterThan(1);
          expect(a.height).toBeLessThan(2.8);
          // Reach (speed / drag) and the fall over a life stay within the sky over the barges.
          expect(a.speed / a.drag).toBeGreaterThan(0.3);
          expect(a.speed / a.drag).toBeLessThan(1.15);
          expect((a.grav / a.drag) * a.life).toBeLessThan(a.height);
          expect(a.life).toBeGreaterThan(1.5);
          expect(a.life).toBeLessThan(7.5);
          expect(a.trail).toBeGreaterThan(0);
          expect(a.trail).toBeLessThan(1.6);
          expect(Math.hypot(...a.lean)).toBeLessThan(0.25);
          expect(a.seed).toBeGreaterThanOrEqual(0);
          expect(a.seed).toBeLessThan(1);
          for (const c of [a.head, a.tail]) expect(Number.isInteger(c) && c >= 0 && c < 8).toBe(true);
          expect(a.pistil).toBeGreaterThanOrEqual(-1);
          expect(a.pistil).toBeLessThan(8);
        }
      }
    }
  });

  it("gives willows and brocades gold hanging trails, strobes their blink, crackles their pop", () => {
    const r = mulberry(5);
    const w = shell("willow", r, false);
    expect(w.trail).toBeGreaterThan(0.8);
    expect(w.life).toBeGreaterThan(4.5);
    expect(shell("strobe", r, false).flags & 1).toBe(1);
    expect(shell("crackle", r, false).flags & 2).toBe(2);
  });
});

describe("slot uniforms", () => {
  it("packs each slot's live shell and leaves idle slots empty", () => {
    const sc = showScript(3);
    const out = new Float32Array(FW_SLOTS * 16);
    const s = sc[0]!;
    packSlots(sc, s.t + 0.5, out);
    const o = s.slot * 16;
    expect(out[o]).toBeCloseTo(0.5, 5);
    expect(out[o + 1]).toBe(KINDS.indexOf(s.kind) + 1);
    let empty = 0;
    for (let k = 0; k < FW_SLOTS; k++) if (out[k * 16 + 1] === 0) empty++;
    expect(empty).toBeGreaterThan(0);
    packSlots(sc, SHOW_PERIOD_S + 1, out);
    for (let k = 0; k < FW_SLOTS; k++) expect(out[k * 16 + 1]).toBe(0);
  });
});
