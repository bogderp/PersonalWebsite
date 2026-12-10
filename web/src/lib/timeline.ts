import type { Experience } from "../content/schemas";
import { uniqueSlugs } from "./format";
import { groupByCompany } from "./experience";

export type Row = { company: string; title: string; start: string; end: string | null; kind?: "role" | "student" };
export type CompanyBand = {
  company: string; slug: string; start: string; end: string;
  startFrac: number; endFrac: number; titles: string[];
  promotions: { month: string; frac: number; title: string }[];
};

const idx = (m: string) => {
  const [y = 0, mo = 1] = m.split("-").map(Number);
  return y * 12 + (mo - 1);
};
const round = (n: number) => Math.round(n * 1e5) / 1e5;

export function careerBands(rows: Row[], o: { now: string }) {
  const roles = rows
    .filter((r) => r.kind !== "student")
    .map((r) => ({ ...r, end: r.end ?? o.now }))
    .sort((a, b) => idx(a.start) - idx(b.start));
  if (!roles.length) return { bands: [] as CompanyBand[], years: [] as { year: number; frac: number }[] };

  const firstYear = Number(roles[0]!.start.slice(0, 4));
  const axisStart = firstYear * 12;
  const span = Math.max(1, idx(o.now) - axisStart);
  const frac = (m: string) => round(Math.min(1, Math.max(0, (idx(m) - axisStart) / span)));

  const groups: (typeof roles)[] = [];
  for (const r of roles) {
    const g = groups.at(-1);
    const prev = g?.at(-1);
    if (g && prev && prev.company === r.company && idx(r.start) - idx(prev.end) <= 1) g.push(r);
    else groups.push([r]);
  }

  const slugs = uniqueSlugs(groups.map((g) => g[0]!.company));
  const bands: CompanyBand[] = groups.map((g, i) => {
    const end = g.reduce((m, r) => (idx(r.end) > idx(m) ? r.end : m), g[0]!.end);
    return {
      company: g[0]!.company,
      slug: slugs[i]!,
      start: g[0]!.start,
      end,
      startFrac: frac(g[0]!.start),
      endFrac: frac(end),
      titles: g.map((r) => r.title),
      promotions: g.slice(1).map((r) => ({ month: r.start, frac: frac(r.start), title: r.title })),
    };
  });

  const years: { year: number; frac: number }[] = [];
  for (let y = firstYear; y * 12 <= idx(o.now); y++) years.push({ year: y, frac: round((y * 12 - axisStart) / span) });
  return { bands, years };
}

/** A promotion's position as a percent of its band; 0 on a zero-width band. */
export function promoOffset(frac: number, b: { startFrac: number; endFrac: number }): number {
  const w = b.endFrac - b.startFrac;
  return w > 0 ? ((frac - b.startFrac) / w) * 100 : 0;
}

/** Anchor ids for `groupByCompany(rows)` groups, so every `careerBands` slug lands on the about page. */
export function groupAnchors(rows: Experience[], o: { now: string }) {
  const bySlug = new Map(careerBands(rows, o).bands.map((b) => [`${b.company}|${b.start}`, b.slug]));
  return groupByCompany(rows).map((g) => {
    const hits = [...g.roles].reverse().flatMap((r) => {
      const slug = bySlug.get(`${g.company}|${r.start}`);
      return slug ? [{ start: r.start, slug }] : [];
    });
    return { id: hits[0]?.slug, roleIds: Object.fromEntries(hits.slice(1).map((h) => [h.start, h.slug])) };
  });
}
