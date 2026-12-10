// Stands in for gsap's MotionPathPlugin: one getPointAtLength, no plugin weight.
export function placeOnPath(path: SVGGeometryElement, frac: number): { x: number; y: number } {
  const total = path.getTotalLength();
  const f = Math.min(1, Math.max(0, frac));
  // A zero-length or unmeasured path would otherwise feed NaN into cx/cy.
  const at = Number.isFinite(total) && total > 0 && Number.isFinite(f) ? total * f : 0;
  return path.getPointAtLength(at);
}
