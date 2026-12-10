const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

export function isSoftwareRenderer(renderer: string): boolean {
  return SOFTWARE.test(renderer);
}

export function rendererString(gl: WebGL2RenderingContext): string {
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  const r = gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  return typeof r === "string" ? r : "";
}

/** Renderer of a throwaway context, or null without WebGL2; the real canvas keeps its own attributes. */
export function probeRenderer(): string | null {
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return null;
  const r = rendererString(gl);
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return r;
}
