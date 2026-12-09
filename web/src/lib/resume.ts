import type { Experience } from "../content/schemas";

type Role = { title: string; start: string; end: string | null; summary?: string };
type Group = { company: string; location: string; roles: Role[] };

export function groupByCompany(rows: Experience[]): Group[] {
  const sorted = [...rows].sort((a, b) => b.start.localeCompare(a.start));
  const groups: Group[] = [];
  for (const r of sorted) {
    const role: Role = { title: r.title, start: r.start, end: r.end, ...(r.summary ? { summary: r.summary } : {}) };
    const last = groups.at(-1);
    if (last?.company === r.company) last.roles.push(role);
    else groups.push({ company: r.company, location: r.location, roles: [role] });
  }
  return groups;
}
