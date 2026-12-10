import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { connectorPath, connectorRange, type Pt } from "../lib/thread";
import { SCRUB } from "./triggers";
import type { MountedScene, SceneName, ThreadModule } from "./types";

const ORDER: SceneName[] = ["signal", "state", "career", "agents"];
const SVG = "http://www.w3.org/2000/svg";
const clamp = (n: number) => Math.min(1, Math.max(0, n));

type Role = "out" | "in";
type Line = { path: SVGPathElement; dot: SVGCircleElement; p: { p: number }; k: number; d: string };

const shown = (root: Element, sel: string) =>
  [...root.querySelectorAll(sel)].find((e) => e.getBoundingClientRect().width > 0) as Element | undefined;

export const thread: ThreadModule = {
  mount(scenes, ctx) {
    const { gsap } = ctx;
    gsap.registerPlugin(DrawSVGPlugin, MotionPathPlugin, ScrollTrigger);

    const chain = ORDER.map((n) => scenes.find((s) => s.name === n)).filter((s): s is MountedScene => !!s);
    if (chain.length < 2) return { cleanup() {} };

    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("class", "thread");
    svg.setAttribute("data-motion-only", "");
    svg.setAttribute("aria-hidden", "true");
    svg.style.cssText =
      "position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none;z-index:1;color:var(--fg)";
    const lines: Line[] = chain.slice(1).map(() => {
      const path = document.createElementNS(SVG, "path");
      path.setAttribute("class", "connector");
      path.setAttribute("style", "fill:none;stroke:currentColor;stroke-width:2px;stroke-linecap:butt;visibility:hidden");
      const dot = document.createElementNS(SVG, "circle");
      dot.setAttribute("class", "head");
      dot.setAttribute("r", "3");
      dot.setAttribute("style", "fill:currentColor;visibility:hidden");
      svg.append(path, dot);
      return { path, dot, p: { p: 0 }, k: 0.5, d: "" };
    });
    document.body.append(svg);

    // Rect-based so a pin's live offset never matters: a pinned anchor is placed where the pin releases or starts.
    const anchor = (s: MountedScene, role: Role, origin: Pt, rail: number): Pt | undefined => {
      let el: Element | undefined;
      let at: "left" | "top" | "rail" = "left";
      if (s.name === "signal") {
        el = s.root.querySelector("svg.trace") ?? undefined;
        at = "rail";
      } else if (s.name === "state") {
        el = s.root.querySelector(role === "in" ? "svg.trace" : ".strip") ?? undefined;
        if (role === "in") at = "rail";
      } else if (s.name === "career") el = shown(s.root, ".wide .strip, .narrow .track");
      else {
        el = shown(s.root, "svg.graph");
        if (el?.classList.contains("v")) at = "top";
      }
      if (!el) return undefined;
      const r = el.getBoundingClientRect();
      const offset = s.pinned ? r.top - s.pinTarget.getBoundingClientRect().top : undefined;
      const pageTop = offset === undefined ? r.top + scrollY : (role === "out" ? s.st.end : s.st.start) + offset;
      const x = at === "rail" ? rail : at === "top" ? r.left + r.width / 2 + scrollX : r.left + scrollX;
      const y = at === "top" ? pageTop : pageTop + r.height / 2;
      return { x: x - origin.x, y: y - origin.y };
    };

    const draw = (i: number) => {
      const line = lines[i]!;
      const { path, dot, p, k } = line;
      const head = clamp(p.p / k);
      const tail = clamp((p.p - k) / (1 - k));
      // Before measure() there is no geometry; motionPath throws on an empty path.
      const off = !line.d || !Number.isFinite(k) || head === 0 || tail === 1;
      path.style.visibility = off ? "hidden" : "visible";
      dot.style.visibility = off || head === 1 ? "hidden" : "visible";
      if (off) return;
      gsap.set(path, { drawSVG: `${tail * 100}% ${head * 100}%` });
      gsap.set(dot, { motionPath: { path, align: path, alignOrigin: [0.5, 0.5], start: head, end: head } });
    };

    // Pinned triggers initialise a tick after mount; the harness refresh calls measure() again.
    const settled = () => chain.every((s) => !s.pinned || (Number.isFinite(s.st.start) && Number.isFinite(s.st.end)));
    const ranges: { start: number; end: number }[] = lines.map(() => ({ start: 0, end: 0 }));
    const measure = () => {
      if (!settled()) return;
      const o = svg.getBoundingClientRect();
      const origin = { x: o.left + scrollX, y: o.top + scrollY };
      const gutter = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--gutter")) || 0;
      const right = document.documentElement.clientWidth - gutter / 2;
      const figure = (scenes.find((s) => s.name === "state") ?? chain[0]!).root;
      const left = (figure.getBoundingClientRect().left + scrollX) / 2;
      chain.slice(1).forEach((to, i) => {
        const from = chain[i]!;
        const rail = from.name === "signal" ? right : left;
        const a = anchor(from, "out", origin, rail);
        const b = anchor(to, "in", origin, rail);
        if (!a || !b) return;
        const line = lines[i]!;
        line.d = connectorPath(a, b, rail - origin.x);
        line.path.setAttribute("d", line.d);
        const r = connectorRange({
          fromY: a.y + origin.y,
          toY: b.y + origin.y,
          vh: innerHeight,
          after: from.pinned || from.name === "signal" ? from.st.end : -Infinity,
          before: to.pinned ? to.st.start : Infinity,
        });
        line.k = (r.turn - r.start) / (r.end - r.start);
        ranges[i] = { start: r.start, end: r.end };
        draw(i);
      });
    };

    const triggers = lines.map((line, i) => {
      const tween = gsap.fromTo(line.p, { p: 0 }, { p: 1, ease: "none", paused: true, onUpdate: () => draw(i) });
      return ScrollTrigger.create({
        animation: tween,
        start: () => {
          if (i === 0) measure();
          return ranges[i]!.start;
        },
        end: () => ranges[i]!.end,
        scrub: SCRUB,
        refreshPriority: -1,
      });
    });

    return {
      cleanup() {
        triggers.forEach((t) => t.kill());
        svg.remove();
      },
    };
  },
};
