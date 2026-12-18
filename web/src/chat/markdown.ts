// Safe Markdown subset for untrusted model output: DOM nodes only, never innerHTML.
const INLINE = /`([^`\n]+)`|\*\*([^*\n]+?)\*\*|\*([^*\s][^*\n]*?)\*|\[([^\]\n]+)\]\(([^)\s]+)\)/;
const ITEM = /^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/;

function safeHref(raw: string): string | null {
  try {
    const u = new URL(raw);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

export type MarkdownOpts = { contactLabel: string; onContact: () => void };

function inline(text: string, into: Node, allowLinks = true, opts?: MarkdownOpts): void {
  for (let rest = text; rest; ) {
    const m = INLINE.exec(rest);
    if (!m) return void into.appendChild(document.createTextNode(rest));
    const [all, code, bold, em, label, url] = m;
    let fallback = false;
    const contact = label !== undefined && allowLinks && url === "#contact" && !!opts;
    const href = label !== undefined && allowLinks && !contact ? safeHref(url!) : null;
    // A link that fails the allowlist stays as literal text.
    if (label !== undefined && !href && !contact) {
      into.appendChild(document.createTextNode(rest.slice(0, m.index + 1)));
      rest = rest.slice(m.index + 1);
      continue;
    }
    if (m.index) into.appendChild(document.createTextNode(rest.slice(0, m.index)));
    if (code !== undefined) into.appendChild(el("code", code));
    else if (bold !== undefined) inline(bold, into.appendChild(document.createElement("strong")), allowLinks, opts);
    else if (em !== undefined) inline(em, into.appendChild(document.createElement("em")), allowLinks, opts);
    else if (contact) {
      // The model's words keep the sentence intact; textContent keeps them inert.
      const own = label!.trim();
      const b = into.appendChild(document.createElement("button"));
      b.type = "button";
      b.className = "contact-link";
      b.textContent = own || opts!.contactLabel;
      b.addEventListener("click", opts!.onContact);
      fallback = !own;
    } else {
      const a = into.appendChild(document.createElement("a"));
      a.href = href!;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      inline(label!, a, false);
    }
    rest = rest.slice(m.index + all.length);
    // The site's own label ends the sentence on its own; a period right after it would float.
    if (fallback) rest = rest.replace(/^[.,;:!?]+/, "");
  }
}

function el(tag: string, text: string): HTMLElement {
  const e = document.createElement(tag);
  e.textContent = text;
  return e;
}

// Sources arrive as chips; a "Sources:" line in the text would repeat them.
const SOURCES_LINE = /^\s*[*_]*sources?[*_]*\s*:/i;
// The unfinished start of such a line, so it never flashes mid-stream.
const SOURCES_PREFIX = /^\s*[*_]*s(?:o(?:u(?:r(?:c(?:es?)?)?)?)?)?[*_]*\s*$/i;

export function renderMarkdown(src: string, into: HTMLElement, opts?: MarkdownOpts): void {
  const out = document.createDocumentFragment();
  let para: string[] = [];
  let list: HTMLElement | null = null;
  const flush = () => {
    if (para.length) inline(para.join(" "), out.appendChild(document.createElement("p")), true, opts);
    para = [];
  };
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  for (const [i, line] of lines.entries()) {
    if (SOURCES_LINE.test(line) || (i === lines.length - 1 && SOURCES_PREFIX.test(line))) {
      flush();
      list = null;
      continue;
    }
    const item = ITEM.exec(line);
    if (item) {
      flush();
      const tag = item[1] ? "ul" : "ol";
      if (!list || list.tagName.toLowerCase() !== tag) list = out.appendChild(document.createElement(tag));
      inline(item[3]!, list.appendChild(document.createElement("li")), true, opts);
    } else if (!line.trim()) {
      flush();
      list = null;
    } else {
      list = null;
      para.push(line.trim());
    }
  }
  flush();
  into.replaceChildren(out);
}
