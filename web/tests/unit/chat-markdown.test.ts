// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { renderMarkdown } from "../../src/chat/markdown";

const render = (src: string) => {
  const el = document.createElement("div");
  renderMarkdown(src, el);
  return el;
};

describe("renderMarkdown", () => {
  it("renders paragraphs, bold, italic, code, lists and numbered lists", () => {
    const el = render("Hi **bold** and *it* and `x<y`.\n\n- a\n- b\n\n1. one\n2. two");
    expect(el.innerHTML).toBe(
      "<p>Hi <strong>bold</strong> and <em>it</em> and <code>x&lt;y</code>.</p><ul><li>a</li><li>b</li></ul><ol><li>one</li><li>two</li></ol>",
    );
  });

  it("leaves half-streamed markers as text", () => {
    expect(render("so **bol").textContent).toBe("so **bol");
    expect(render("- a\n- **b").querySelectorAll("li")).toHaveLength(2);
  });

  it("links keep only http(s) and carry rel and target", () => {
    const a = render("[site](https://example.com/a?b=1)").querySelector("a")!;
    expect(a.getAttribute("href")).toBe("https://example.com/a?b=1");
    expect(a.rel).toBe("noopener noreferrer");
    expect(a.target).toBe("_blank");
  });
});

describe("renderMarkdown with hostile input", () => {
  it("<img onerror> stays text", () => {
    const el = render("<img src=x onerror=alert(1)>");
    expect(el.querySelector("img")).toBeNull();
    expect(el.textContent).toBe("<img src=x onerror=alert(1)>");
  });

  it("a javascript: link is not a link", () => {
    for (const u of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", "vbscript:x"]) {
      const el = render(`[click](${u})`);
      expect(el.querySelector("a")).toBeNull();
      expect(el.textContent).toContain("click");
    }
  });

  it("raw <script> stays text", () => {
    const el = render("<script>alert(1)</script>\n\n**<script>x</script>**");
    expect(el.querySelector("script")).toBeNull();
    expect(el.textContent).toContain("<script>alert(1)</script>");
  });

  it("html inside link labels and bold never becomes elements", () => {
    const el = render("[<b onclick=x>t</b>](https://e.com) **<i>y</i>**");
    expect([...el.querySelectorAll("*")].map((n) => n.tagName)).toEqual(["P", "A", "STRONG"]);
  });
});

describe("contact link", () => {
  const onContact = vi.fn();
  const renderC = (src: string) => {
    const el = document.createElement("div");
    renderMarkdown(src, el, { contactLabel: "Get in touch", onContact });
    return el;
  };

  it("[x](#contact) becomes a button with the model's own words that fires the contact handler", () => {
    const el = renderC("Reach out: [write to him](#contact).");
    const b = el.querySelector("button")!;
    expect(b.type).toBe("button");
    expect(b.textContent).toBe("write to him");
    expect(el.textContent).toBe("Reach out: write to him.");
    expect(el.querySelector("a")).toBeNull();
    b.click();
    expect(onContact).toHaveBeenCalledOnce();
  });

  it("keeps the sentence when the link text fits it", () => {
    const el = renderC("…the projects, [get in touch](#contact) with Bogdan directly.");
    expect(el.textContent).toBe("…the projects, get in touch with Bogdan directly.");
    expect(el.querySelector("button")!.className).toBe("contact-link");
  });

  it("falls back to the site's label for blank link text and drops the punctuation after it", () => {
    const el = renderC("Else, you can [ ](#contact). Then more.");
    expect(el.textContent).toBe("Else, you can Get in touch Then more.");
  });

  it("stays literal without a handler, and other non-http hrefs stay literal with one", () => {
    expect(render("[x](#contact)").querySelector("button")).toBeNull();
    for (const u of ["javascript:alert(1)", "#other", "/contact"]) {
      const el = renderC(`[x](${u})`);
      expect(el.querySelector("a, button")).toBeNull();
      expect(el.textContent).toBe(`[x](${u})`);
    }
  });
});

describe("sources line", () => {
  it("drops a Sources: line, bold or not, keeping the rest", () => {
    expect(render("Answer.\n\n**Sources:** profile, faq").innerHTML).toBe("<p>Answer.</p>");
    expect(render("Answer.\nsource: profile\nMore.").innerHTML).toBe("<p>Answer.</p><p>More.</p>");
  });

  it("never shows the line while it streams in", () => {
    for (const part of ["Answer.\n\nS", "Answer.\n\n**Sour", "Answer.\n\nSources", "Answer.\n\nSources: pro"]) {
      expect(render(part).textContent).toBe("Answer.");
    }
  });

  it("keeps ordinary text that merely mentions sources", () => {
    expect(render("Sources of truth matter.").textContent).toBe("Sources of truth matter.");
  });
});
