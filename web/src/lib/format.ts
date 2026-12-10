const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatMonth(m: string): string {
  const [y, mo] = m.split("-");
  return `${MONTHS[Number(mo) - 1]} ${y}`;
}

export function formatRange(start: string, end: string | null): string {
  return `${formatMonth(start)} to ${end ? formatMonth(end) : "present"}`;
}

export function slugify(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function splitName(name: string): [string, string] {
  const t = name.trim();
  const i = t.indexOf(" ");
  return i < 0 ? [t, ""] : [t.slice(0, i), t.slice(i + 1).trim()];
}

export function uniqueSlugs(names: string[]): string[] {
  const slugs = names.map(slugify);
  // Input slugs are reserved up front so a generated suffix never collides with one.
  const taken = new Set(slugs);
  const seen = new Set<string>();
  return slugs.map((s) => {
    if (!seen.has(s)) {
      seen.add(s);
      return s;
    }
    let k = 2;
    while (taken.has(`${s}-${k}`)) k++;
    const out = `${s}-${k}`;
    taken.add(out);
    return out;
  });
}
