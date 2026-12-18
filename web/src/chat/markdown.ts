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

function inline(text: string, into: Node, allowLinks = true): void {
  for (let rest = text; rest; ) {
    const m = INLINE.exec(rest);
    if (!m) return void into.appendChild(document.createTextNode(rest));
    const [all, code, bold, em, label, url] = m;
    const href = label !== undefined && allowLinks ? safeHref(url!) : null;
    // A link that fails the allowlist stays as literal text.
    if (label !== undefined && !href) {
      into.appendChild(document.createTextNode(rest.slice(0, m.index + 1)));
      rest = rest.slice(m.index + 1);
      continue;
    }
    if (m.index) into.appendChild(document.createTextNode(rest.slice(0, m.index)));
    if (code !== undefined) into.appendChild(el("code", code));
    else if (bold !== undefined) inline(bold, into.appendChild(document.createElement("strong")), allowLinks);
    else if (em !== undefined) inline(em, into.appendChild(document.createElement("em")), allowLinks);
    else {
      const a = into.appendChild(document.createElement("a"));
      a.href = href!;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      inline(label!, a, false);
    }
    rest = rest.slice(m.index + all.length);
  }
}

function el(tag: string, text: string): HTMLElement {
  const e = document.createElement(tag);
  e.textContent = text;
  return e;
}

export function renderMarkdown(src: string, into: HTMLElement): void {
  const out = document.createDocumentFragment();
  let para: string[] = [];
  let list: HTMLElement | null = null;
  const flush = () => {
    if (para.length) inline(para.join(" "), out.appendChild(document.createElement("p")));
    para = [];
  };
  for (const line of src.replace(/\r\n?/g, "\n").split("\n")) {
    const item = ITEM.exec(line);
    if (item) {
      flush();
      const tag = item[1] ? "ul" : "ol";
      if (!list || list.tagName.toLowerCase() !== tag) list = out.appendChild(document.createElement(tag));
      inline(item[3]!, list.appendChild(document.createElement("li")));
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
