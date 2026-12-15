// Build-time half of the inline spoilers: `!!sp words sp!!` becomes a locked span; the words ship in their own file.
import { createHash } from "node:crypto";
import { Marked } from "marked";
import type { BuildLog } from "../content/schemas";

const md = new Marked({ gfm: true, async: false });
const MARK = /!!sp|sp!!/g;
// Private-use brackets survive markdown untouched; a span's index sits between them.
const TOKEN = /(\d+)/g;
const FILL = "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua ";

export const SPAN_LABEL = "Spoiler, activate to reveal";

/** Pulls each marked span out of `src`, leaving a token; throws naming `where` on any unbalanced or nested marker. */
export function splitSpans(src: string, where: string): { text: string; spans: string[] } {
  const spans: string[] = [];
  let text = "";
  let from = 0;
  let open = -1;
  for (const m of src.matchAll(MARK)) {
    const isOpen = m[0] === "!!sp";
    if (isOpen && open >= 0) throw new Error(`${where}: nested "!!sp" inside an open span`);
    if (!isOpen && open < 0) throw new Error(`${where}: "sp!!" closes a span that was never opened`);
    if (isOpen) {
      text += src.slice(from, m.index);
      open = m.index + m[0].length;
    } else {
      const words = src.slice(open, m.index).trim();
      if (!words) throw new Error(`${where}: empty spoiler span`);
      if (/\n\s*\n/.test(words)) throw new Error(`${where}: a spoiler span cannot cross a paragraph break`);
      text += `${spans.length}`;
      spans.push(words);
      open = -1;
    }
    from = m.index + m[0].length;
  }
  if (open >= 0) throw new Error(`${where}: "!!sp" is never closed`);
  return { text: text + src.slice(from), spans };
}

/** Neutral id: a hash of where the span sits, so it names neither its words nor what they hide. */
export function spanId(scope: string, n: number): string {
  return `s${createHash("sha1").update(`${scope}#${n}`).digest("hex").slice(0, 10)}`;
}

const filler = (n: number) => FILL.repeat(Math.ceil(n / FILL.length)).slice(0, n).trim();

function lockedSpan(id: string, length: number): string {
  return `<span class="isp" data-isp="${id}" data-state="locked"><span class="isp-lock" data-isp-lock role="button" tabindex="0" aria-label="${SPAN_LABEL}" data-fill="${filler(length)}"></span></span>`;
}

function render(src: string, scope: string, where: string, inline: boolean): string {
  const { text, spans } = splitSpans(src, where);
  const html = inline ? (md.parseInline(text) as string) : (md.parse(text) as string);
  return html.replace(TOKEN, (_, n: string) => lockedSpan(spanId(scope, Number(n)), spans[Number(n)]!.length));
}

/** Markdown to HTML with locked spans in place of marked words. */
export const renderSpoilerMarkdown = (src: string, scope: string, where: string) => render(src, scope, where, false);
export const renderSpoilerInline = (src: string, scope: string, where: string) => render(src, scope, where, true);

/** The text with every marked span cut out, for places that must never carry the words (meta description). */
export const stripSpans = (src: string, where = "text") => splitSpans(src, where).text.replace(TOKEN, "…");

type Field = { scope: string; where: string; text: string };

export function fieldsOf(log: Pick<BuildLog, "intro" | "records">): Field[] {
  return [
    { scope: "intro", where: "build-log intro", text: log.intro },
    ...log.records.flatMap((r) => [
      { scope: `${r.id}.title`, where: `build-log record "${r.id}" title`, text: r.title },
      { scope: `${r.id}.body`, where: `build-log record "${r.id}" body`, text: r.body },
    ]),
  ];
}

/** Every span's id and its rendered words, for the files the page fetches on confirm. */
export function collectSpans(log: Pick<BuildLog, "intro" | "records">): { id: string; html: string }[] {
  return fieldsOf(log).flatMap((f) =>
    splitSpans(f.text, f.where).spans.map((s, n) => ({ id: spanId(f.scope, n), html: md.parseInline(s) as string })),
  );
}
