import { spawn, type ChildProcess } from "node:child_process";
import { describe, expect, it } from "vitest";

const idle = [process.execPath, "-e", "setInterval(()=>{},1e3)"];

function start(watchPid: number, cmd: string[]) {
  const wrapper = spawn(
    process.execPath,
    ["scripts/e2e-server.mjs", "--watch-pid", String(watchPid), "--", ...cmd],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  const childPid = new Promise<number>((resolve, reject) => {
    let buf = "";
    wrapper.stdout.on("data", (d) => {
      buf += d;
      const m = buf.match(/^child (\d+)\n/);
      if (m) resolve(Number(m[1]));
    });
    wrapper.on("error", reject);
  });
  const exit = new Promise<number | null>((resolve) => wrapper.on("exit", (c) => resolve(c)));
  return { wrapper, childPid, exit };
}

// Runs in finally so a failed assertion cannot leave a process holding the worker's stdio pipes.
function cleanup(procs: ChildProcess[], pid?: number) {
  for (const p of procs) p.kill("SIGKILL");
  if (pid === undefined) return;
  try {
    process.kill(pid, "SIGKILL");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ESRCH") throw e;
  }
}

const timeout = (ms: number) =>
  new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`no exit within ${ms} ms`)), ms));

const gone = (pid: number) => expect(() => process.kill(pid, 0)).toThrow(/ESRCH/);

describe("e2e server wrapper", () => {
  it("stops its child and exits 0 when the watched process dies", async () => {
    const watched = spawn("sleep", ["1"]);
    const w = start(watched.pid!, idle);
    let pid: number | undefined;
    try {
      pid = await w.childPid;
      expect(await Promise.race([w.exit, timeout(5000)])).toBe(0);
      gone(pid);
    } finally {
      cleanup([watched, w.wrapper], pid);
    }
  });

  it("forwards SIGTERM to its child", async () => {
    const watched = spawn("sleep", ["30"]);
    const w = start(watched.pid!, idle);
    let pid: number | undefined;
    try {
      pid = await w.childPid;
      w.wrapper.kill("SIGTERM");
      await Promise.race([w.exit, timeout(3000)]);
      gone(pid);
    } finally {
      cleanup([watched, w.wrapper], pid);
    }
  });

  it("exits with the child's code when the child exits first", async () => {
    const watched = spawn("sleep", ["30"]);
    const w = start(watched.pid!, [process.execPath, "-e", "process.exit(3)"]);
    try {
      expect(await Promise.race([w.exit, timeout(3000)])).toBe(3);
    } finally {
      cleanup([watched, w.wrapper]);
    }
  });
});
