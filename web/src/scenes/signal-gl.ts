export interface Renderer {
  draw(samples: number[], amp: number): void;
  resize(w: number, h: number, dpr: number): void;
  setColor(c: string): void;
  dispose(): void;
}

const FADE = 0.82;
const HALF = 1; // CSS px of solid stroke either side of the centre
const FEATHER = 1; // CSS px of soft edge beyond it

// Resolving through a 2D canvas accepts any CSS colour syntax.
export function parseColor(css: string): [number, number, number] {
  const c = document.createElement("canvas");
  c.width = c.height = 1;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = css;
  ctx.fillRect(0, 0, 1, 1);
  const d = ctx.getImageData(0, 0, 1, 1).data;
  return [d[0]! / 255, d[1]! / 255, d[2]! / 255];
}

const FADE_VS = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
// The subtracted constant lets 8-bit ghosts reach zero instead of sticking at 1 or 2.
const FADE_FS = `#version 300 es
precision mediump float;
uniform sampler2D prev;
uniform float mul;
uniform float sub;
in vec2 uv;
out vec4 o;
void main() { o = max(texture(prev, uv) * mul - sub, 0.0); }`;
const LINE_VS = `#version 300 es
in vec3 a;
uniform vec2 size;
out float d;
void main() {
  d = a.z;
  gl_Position = vec4(a.x / size.x * 2.0 - 1.0, 1.0 - a.y / size.y * 2.0, 0.0, 1.0);
}`;
const LINE_FS = `#version 300 es
precision mediump float;
uniform vec3 color;
uniform float edge;
in float d;
out vec4 o;
void main() {
  float a = clamp(edge - abs(d), 0.0, 1.0);
  o = vec4(color * a, a);
}`;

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

function program(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram | null {
  const make = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  };
  const v = make(gl.VERTEX_SHADER, vs);
  const f = make(gl.FRAGMENT_SHADER, fs);
  if (!v || !f) return null;
  const p = gl.createProgram()!;
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
}

export function createScope(canvas: HTMLCanvasElement, color: string, afterglow = true): Renderer | null {
  const gl = canvas.getContext("webgl2", { premultipliedAlpha: true });
  if (!gl) return null;
  const fade = program(gl, FADE_VS, FADE_FS);
  const line = program(gl, LINE_VS, LINE_FS);
  if (!fade || !line) return null;

  const loc = {
    prev: gl.getUniformLocation(fade, "prev"),
    mul: gl.getUniformLocation(fade, "mul"),
    sub: gl.getUniformLocation(fade, "sub"),
    size: gl.getUniformLocation(line, "size"),
    color: gl.getUniformLocation(line, "color"),
    edge: gl.getUniformLocation(line, "edge"),
  };
  const buf = gl.createBuffer();
  const aLoc = gl.getAttribLocation(line, "a");
  const targets = [0, 1].map(() => ({ tex: gl.createTexture()!, fbo: gl.createFramebuffer()! }));
  let read = 0;
  let w = 1;
  let h = 1;
  let dpr = 1;
  let rgb = parseColor(color);
  let verts = new Float32Array(0);

  const alloc = () => {
    targets.forEach((t) => {
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    });
  };

  const pass = (src: number, mul: number, sub: number) => {
    gl.disable(gl.BLEND);
    gl.useProgram(fade);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, targets[src]!.tex);
    gl.uniform1i(loc.prev, 0);
    gl.uniform1f(loc.mul, mul);
    gl.uniform1f(loc.sub, sub);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  // A non-finite sample ends the line, which is how the intro reveals it from the left.
  const strip = (samples: number[], amp: number): number => {
    let n = samples.findIndex((v) => !Number.isFinite(v));
    if (n < 0) n = samples.length;
    if (n < 2) return 0;
    if (verts.length < n * 6) verts = new Float32Array(n * 6);
    const pt = (i: number) => [(i / (samples.length - 1)) * w, h / 2 - samples[i]! * amp * (h / 2)] as const;
    const ext = HALF + FEATHER;
    for (let i = 0; i < n; i++) {
      const [x, y] = pt(i);
      const [x0, y0] = pt(Math.max(i - 1, 0));
      const [x1, y1] = pt(Math.min(i + 1, n - 1));
      const tx = x1 - x0;
      const ty = y1 - y0;
      const len = Math.hypot(tx, ty) || 1;
      const nx = (-ty / len) * ext * dpr;
      const ny = (tx / len) * ext * dpr;
      verts.set([x + nx, y + ny, ext, x - nx, y - ny, -ext], i * 6);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, verts.subarray(0, n * 6), gl.DYNAMIC_DRAW);
    return n * 2;
  };

  return {
    resize(cssW, cssH, ratio) {
      dpr = ratio;
      w = Math.max(1, Math.round(cssW * ratio));
      h = Math.max(1, Math.round(cssH * ratio));
      canvas.width = w;
      canvas.height = h;
      alloc();
    },
    setColor(c) {
      rgb = parseColor(c);
    },
    draw(samples, amp) {
      if (gl.isContextLost()) return;
      const write = 1 - read;
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets[write]!.fbo);
      gl.viewport(0, 0, w, h);
      pass(read, afterglow ? FADE : 0, afterglow ? 0.012 : 0);

      const count = strip(samples, amp);
      if (count) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(line);
        gl.uniform2f(loc.size, w, h);
        gl.uniform3f(loc.color, rgb[0], rgb[1], rgb[2]);
        gl.uniform1f(loc.edge, HALF + FEATHER);
        gl.enableVertexAttribArray(aLoc);
        gl.vertexAttribPointer(aLoc, 3, gl.FLOAT, false, 12, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, count);
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      pass(write, 1, 0);
      read = write;
      canvas.dispatchEvent(new Event("frame"));
    },
    dispose() {
      if (gl.isContextLost()) return;
      targets.forEach((t) => {
        gl.deleteTexture(t.tex);
        gl.deleteFramebuffer(t.fbo);
      });
      gl.deleteBuffer(buf);
      gl.deleteProgram(fade);
      gl.deleteProgram(line);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
