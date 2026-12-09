const PHONE = /(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g;
const ZIP = /\b\d{5}(-\d{4})?\b/g;
const STREET =
  /\b\d{1,5}\s+\w+(\s\w+)?\s+(Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Court|Ct)\b/gi;

// Erasable TypeScript only: render-resume.mjs imports this through Node type stripping.
export function findPrivateData(text: string): string[] {
  return [PHONE, ZIP, STREET].flatMap((re) => [...text.matchAll(re)].map((m) => m[0].trim()));
}
