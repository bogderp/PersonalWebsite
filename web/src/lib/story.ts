import type { Act, Beat, Story } from "../content/schemas";

export interface FlatBeat {
  act: Act;
  beat: Beat;
  actIndex: number;
  beatIndex: number;
  index: number;
  anchor: string;
  number: string;
  /** 1-based screen; beats that share one (two-up / swipe deck) share the number. */
  screen: number;
}

// Mirrors the GROUPS in particles/two-up.ts and deck.ts; consecutive matches share a screen.
function groupOf(b: Beat): string {
  if (b.formation === "agent-paths" && (b.focus === 3 || b.focus === 6)) return "agent-paths";
  if (b.formation === "projects") return (b.focus ?? 0) <= 3 ? "projects-trio" : "projects-duo";
  return ["pillars", "factory", "career-pair"].includes(b.formation ?? "") ? (b.formation as string) : "";
}

// The first beat shares its act's id, so its article carries no DOM id of its own.
export function beatAnchor(act: Act, beat: Beat): string {
  return act.beats[0] === beat ? act.id : `${act.id}-${beat.id}`;
}

export function flattenStory(story: Story): FlatBeat[] {
  const out: FlatBeat[] = [];
  story.acts.forEach((act, actIndex) => {
    act.beats.forEach((beat, beatIndex) => {
      out.push({
        act,
        beat,
        actIndex,
        beatIndex,
        index: out.length,
        anchor: beatAnchor(act, beat),
        number: String(actIndex).padStart(2, "0"),
        screen: 0,
      });
    });
  });
  let screen = 0;
  out.forEach((f, i) => {
    const g = groupOf(f.beat);
    if (!g || g !== groupOf(out[i - 1]?.beat ?? ({} as Beat))) screen++;
    f.screen = screen;
  });
  return out;
}

export function posterKey(beat: Beat): string {
  return `${beat.formation}${beat.camera ? `--${beat.camera}` : ""}${beat.focus ? `--f${beat.focus}` : ""}`;
}

// A camera change reuses the built formation, so it is not part of the build key.
export function buildKey(beat: Beat): string {
  return `${beat.formation}${beat.focus ? `--f${beat.focus}` : ""}`;
}

const PAGES = new Set(["/", "/about", "/agents"]);

export function checkMoreLinks(
  story: Story,
  routes: { work: string[]; about: readonly string[] },
): string[] {
  const anchors = new Set(flattenStory(story).map((f) => f.anchor));
  const bad: string[] = [];
  for (const { act, beat } of flattenStory(story)) {
    const href = beat.more?.href;
    if (!href || href.startsWith("https://")) continue;
    const ok = href.startsWith("#")
      ? anchors.has(href.slice(1))
      : href.startsWith("/work/")
        ? routes.work.includes(href.slice("/work/".length))
        : href.startsWith("/about#")
          ? routes.about.includes(href.slice("/about#".length))
          : PAGES.has(href);
    if (!ok) bad.push(`${act.id}/${beat.id}: ${href} does not resolve`);
  }
  return bad;
}

export function pairStyle(colors: Act["colors"]): string {
  return `--c1:${colors[0]};--c2:${colors[1]}`;
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
