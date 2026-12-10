const WARM_MS = 1000;
const WARM = `try { new OffscreenCanvas(1, 1).getContext("webgl2"); } catch {} postMessage(0);`;

// A cold GPU process stalls frames for ~0.5 s on software GL while its first WebGL context starts;
// warming it in a worker before the harness mounts keeps that stall out of every scene frame.
// Motion waits on this, so a worker that hangs is cut off after WARM_MS.
export function warmGl(): Promise<void> {
  const url = URL.createObjectURL(new Blob([WARM], { type: "text/javascript" }));
  return new Promise<void>((done) => {
    let worker: Worker;
    try {
      worker = new Worker(url);
    } catch {
      return done();
    }
    const finish = () => {
      clearTimeout(timer);
      worker.terminate();
      done();
    };
    const timer = setTimeout(finish, WARM_MS);
    worker.onmessage = finish;
    worker.onerror = (e) => {
      e.preventDefault();
      finish();
    };
  }).finally(() => URL.revokeObjectURL(url));
}
