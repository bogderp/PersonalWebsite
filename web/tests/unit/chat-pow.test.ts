import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { YIELD_EVERY, solve } from "../../src/chat/pow";

// Verifier-side helper: what the server does with a submitted counter.
export function verifyPow(nonce: string, counter: number, bits: number): boolean {
  const digest = createHash("sha256").update(`${nonce}:${counter}`, "utf8").digest();
  let zeros = 0;
  for (const byte of digest) {
    if (byte === 0) {
      zeros += 8;
      continue;
    }
    zeros += Math.clz32(byte) - 24;
    break;
  }
  return zeros >= bits;
}

const noYield = async () => {};

describe("solve", () => {
  it("yields a counter whose sha256(`${nonce}:${counter}`) has bits leading zero bits", async () => {
    for (const [nonce, bits] of [["abc", 8], ["n-é-ü", 12], ["x".repeat(100), 10]] as const) {
      const counter = await solve(nonce, bits, undefined, noYield);
      expect(verifyPow(nonce, counter, bits)).toBe(true);
    }
  });

  it("the verifier rejects a wrong counter", async () => {
    const counter = await solve("wrong-counter", 12, undefined, noYield);
    expect(verifyPow("wrong-counter", counter, 12)).toBe(true);
    expect(verifyPow("wrong-counter", counter + 1, 12)).toBe(false);
    expect(verifyPow("other-nonce", counter, 12)).toBe(false);
  });

  it("returns the smallest passing counter", async () => {
    const counter = await solve("smallest", 10, undefined, noYield);
    for (let c = 0; c < counter; c++) expect(verifyPow("smallest", c, 10)).toBe(false);
  });

  it("aborts on signal", async () => {
    const ctl = new AbortController();
    ctl.abort();
    await expect(solve("n", 24, ctl.signal, noYield)).rejects.toThrow();
  });

  it("aborts when the signal fires during a yield", async () => {
    const ctl = new AbortController();
    const yieldFn = async () => ctl.abort();
    await expect(solve("n", 32, ctl.signal, yieldFn)).rejects.toThrow();
  });

  it("yields to the event loop once per YIELD_EVERY hashes of work", async () => {
    let nonce = "";
    let expected = 0;
    for (let i = 0; !expected; i++) {
      nonce = `yield-${i}`;
      const c = await solve(nonce, 14, undefined, noYield);
      expected = Math.floor(c / YIELD_EVERY);
    }
    let yields = 0;
    await solve(nonce, 14, undefined, async () => void yields++);
    expect(yields).toBe(expected);
  });

  it("really lets macrotasks run while solving", async () => {
    let ran = false;
    setTimeout(() => (ran = true), 0);
    let nonce = "";
    for (let i = 0; ; i++) {
      nonce = `real-${i}`;
      if ((await solve(nonce, 14, undefined, noYield)) >= YIELD_EVERY) break;
    }
    await solve(nonce, 14);
    expect(ran).toBe(true);
  });
});
