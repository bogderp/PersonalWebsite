import { describe, expect, it } from "vitest";
import { makeWorld, movePaddle, stepWorld } from "../../src/particles/arcade/physics";
import { thin } from "../../src/particles/arcade/bricks";

const world = (bricks: { x: number; y: number }[] = [{ x: 200, y: 100 }]) => makeWorld(400, 600, bricks, 12);

describe("stepWorld", () => {
  it("bounces off the side walls and ceiling", () => {
    const w = world();
    Object.assign(w.ball, { x: 5, y: 300, vx: -100, vy: 0 });
    stepWorld(w, 0.05);
    expect(w.ball.vx).toBeGreaterThan(0);
    Object.assign(w.ball, { x: 200, y: 4, vx: 0, vy: -100 });
    stepWorld(w, 0.05);
    expect(w.ball.vy).toBeGreaterThan(0);
  });
  it("breaks a brick it hits and reflects", () => {
    const w = world();
    Object.assign(w.ball, { x: 200, y: 130, vx: 0, vy: -300 });
    const r = stepWorld(w, 0.05);
    expect(r.hits).toBe(1);
    expect(w.score).toBe(1);
    expect(w.ball.vy).toBeGreaterThan(0);
    expect(r.cleared).toBe(true);
  });
  it("does not tunnel a brick at speed", () => {
    const w = world();
    Object.assign(w.ball, { x: 200, y: 200, vx: 0, vy: -4000 });
    expect(stepWorld(w, 0.05).hits).toBe(1);
  });
  it("bounces off the paddle by hit offset", () => {
    const w = world();
    movePaddle(w, 200);
    Object.assign(w.ball, { x: 200 + w.paddle.w / 2 - 4, y: w.paddle.y - 8, vx: 0, vy: 300 });
    stepWorld(w, 0.02);
    expect(w.ball.vy).toBeLessThan(0);
    expect(w.ball.vx).toBeGreaterThan(0);
  });
  it("reports a lost ball below the floor", () => {
    const w = world();
    movePaddle(w, 20);
    Object.assign(w.ball, { x: 380, y: 590, vx: 0, vy: 400 });
    let lost = false;
    for (let i = 0; i < 10; i++) lost ||= stepWorld(w, 0.05).lost;
    expect(lost).toBe(true);
  });
  it("keeps the paddle inside the field", () => {
    const w = world();
    movePaddle(w, -50);
    expect(w.paddle.x).toBe(w.paddle.w / 2);
  });
});

describe("thin", () => {
  it("keeps one brick per cell and lifts them above the floor", () => {
    const pts = Array.from({ length: 400 }, (_, i) => ({ x: 50 + (i % 20) * 3, y: 400 + Math.floor(i / 20) * 3, color: "red" }));
    const f = thin(pts, 400, 300);
    expect(f.bricks.length).toBeLessThan(pts.length);
    expect(Math.max(...f.bricks.map((b) => b.y))).toBeLessThanOrEqual(300);
  });
});
