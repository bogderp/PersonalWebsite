import type { BuildLog } from "../content/schemas";

// One entry per rule: a field reports each rule at most once.
const RULES: [string, RegExp][] = [
  ["email address", /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/],
  ["mailto:", /mailto:/i],
  ["#123 reference", /#\d+/],
  ["ABC-123 reference", /\b[A-Z][A-Z0-9]+-\d+\b/],
  ["PR or ticket number", /\b(?:PR|ticket)\s*#?\d+/i],
  ["hex run with a digit", /\b(?=[0-9a-f]*\d)[0-9a-f]{7,}\b/i],
  [".jsonl path", /\.jsonl\b/i],
  [".superpowers path", /\.superpowers\b/i],
  ["double-quoted span", /"[^"]*"/],
  ["curly-quoted span", /“[^”]*”/],
];

function* strings(value: unknown, path: string): Generator<[string, string]> {
  if (typeof value === "string") yield [path, value];
  else if (Array.isArray(value)) for (const [i, v] of value.entries()) yield* strings(v, path ? `${path}.${i}` : `${i}`);
  else if (value && typeof value === "object")
    for (const [k, v] of Object.entries(value)) yield* strings(v, path ? `${path}.${k}` : k);
}

/** Leaks the committed build log must not carry (spec: Sanitization rules). */
export function lintBuildLog(log: BuildLog): string[] {
  const hits: string[] = [];
  for (const [path, text] of strings(log, "")) {
    for (const [reason, re] of RULES) if (re.test(text)) hits.push(`${path}: ${reason}`);
  }
  return hits;
}

export function usesFormation(
  story: { acts: { beats: { formation: string }[] }[] } | undefined,
  id: string,
): boolean {
  return !!story?.acts.some((a) => a.beats.some((b) => b.formation === id));
}
