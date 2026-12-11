// Block-breaker step: pure, in CSS px, y down. Bricks are round (they are particles).
export interface Brick {
  x: number;
  y: number;
  alive: boolean;
}
export interface World {
  w: number;
  h: number;
  brickR: number;
  bricks: Brick[];
  paddle: { x: number; y: number; w: number };
  ball: { x: number; y: number; vx: number; vy: number; r: number };
  score: number;
}
export interface StepResult {
  hits: number;
  lost: boolean;
  cleared: boolean;
}

export const PADDLE_H = 8;
const MAX_ANGLE = 1.1;
export const SPEEDUP = 1.012;
export const MAX_SPEED_PER_H = 1.25;

export function makeWorld(w: number, h: number, bricks: { x: number; y: number }[], brickR: number): World {
  const paddle = { x: w / 2, y: h - Math.max(36, h * 0.07), w: Math.max(90, Math.min(160, w * 0.18)) };
  const speed = h * 0.62;
  return {
    w,
    h,
    brickR,
    bricks: bricks.map((b) => ({ ...b, alive: true })),
    paddle,
    ball: { x: paddle.x, y: paddle.y - 14, vx: speed * 0.35, vy: -speed * 0.94, r: 6 },
    score: 0,
  };
}

export function movePaddle(wd: World, x: number) {
  const half = wd.paddle.w / 2;
  wd.paddle.x = Math.max(half, Math.min(wd.w - half, x));
}

/** Advances by dt seconds in sub-steps small enough that the ball cannot tunnel a brick. */
export function stepWorld(wd: World, dt: number): StepResult {
  const res: StepResult = { hits: 0, lost: false, cleared: false };
  const b = wd.ball;
  const n = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy) * dt) / (wd.brickR * 0.6)));
  const h = dt / n;
  for (let s = 0; s < n && !res.lost; s++) {
    b.x += b.vx * h;
    b.y += b.vy * h;
    if (b.x < b.r) [b.x, b.vx] = [b.r, Math.abs(b.vx)];
    else if (b.x > wd.w - b.r) [b.x, b.vx] = [wd.w - b.r, -Math.abs(b.vx)];
    if (b.y < b.r) [b.y, b.vy] = [b.r, Math.abs(b.vy)];
    const p = wd.paddle;
    if (b.vy > 0 && b.y + b.r >= p.y && b.y - b.r <= p.y + PADDLE_H && Math.abs(b.x - p.x) <= p.w / 2 + b.r) {
      const off = Math.max(-1, Math.min(1, (b.x - p.x) / (p.w / 2)));
      const speed = Math.min(Math.hypot(b.vx, b.vy), wd.h * MAX_SPEED_PER_H);
      b.vx = Math.sin(off * MAX_ANGLE) * speed;
      b.vy = -Math.cos(off * MAX_ANGLE) * speed;
      b.y = p.y - b.r;
    }
    const reach = wd.brickR + b.r;
    for (const k of wd.bricks) {
      if (!k.alive) continue;
      const dx = b.x - k.x;
      const dy = b.y - k.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > reach * reach) continue;
      k.alive = false;
      res.hits++;
      wd.score++;
      const d = Math.sqrt(d2) || 1;
      const nx = dx / d;
      const ny = dy / d;
      const dot = b.vx * nx + b.vy * ny;
      // Only reflect when moving into the brick, so overlapping bricks don't trap the ball.
      if (dot < 0) {
        b.vx -= 2 * dot * nx;
        b.vy -= 2 * dot * ny;
      }
      const sp = Math.hypot(b.vx, b.vy);
      if (sp < wd.h * MAX_SPEED_PER_H) {
        b.vx *= SPEEDUP;
        b.vy *= SPEEDUP;
      }
      break;
    }
    if (b.y - b.r > wd.h) res.lost = true;
  }
  res.cleared = wd.bricks.every((k) => !k.alive);
  return res;
}
