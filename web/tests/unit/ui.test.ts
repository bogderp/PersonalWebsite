import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import Button from "../../src/components/ui/Button.astro";
import Prose from "../../src/components/ui/Prose.astro";
import Section from "../../src/components/ui/Section.astro";

let c: AstroContainer;
beforeAll(async () => {
  c = await AstroContainer.create();
});

const renderButton = (props: { href: string; variant?: "primary" | "secondary"; download?: boolean }) =>
  c.renderToString(Button, { props, slots: { default: "Label" } });

describe("ui components", () => {
  it("renders a primary button as a link with no arrow", async () => {
    const html = await c.renderToString(Button, {
      props: { href: "/agents" },
      slots: { default: "How I build with agents" },
    });
    expect(html).toContain('href="/agents"');
    expect(html).toMatch(/class="[^"]*btn-primary/);
    expect(html).not.toMatch(/→|&rarr;|&#8594;/);
  });

  it("renders a secondary button", async () => {
    expect(await renderButton({ href: "/about", variant: "secondary" })).toMatch(
      /class="[^"]*btn-secondary/,
    );
  });

  it("adds download when asked", async () => {
    expect(await renderButton({ href: "/resume.pdf", download: true })).toMatch(/\sdownload/);
  });

  it("omits download by default", async () => {
    expect(await renderButton({ href: "/" })).not.toMatch(/\sdownload/);
  });

  it("renders a section labelled by its h2", async () => {
    const html = await c.renderToString(Section, { props: { id: "work", heading: "Selected work" } });
    expect(html).toContain('aria-labelledby="work"');
    expect(html).toContain('id="work-section"');
    expect(html).toMatch(/<h2[^>]*id="work"[^>]*>Selected work<\/h2>/);
  });

  it("renders the section slot after the heading", async () => {
    const html = await c.renderToString(Section, {
      props: { id: "work", heading: "Selected work" },
      slots: { default: "<p>body</p>" },
    });
    expect(html.indexOf("<p>body</p>")).toBeGreaterThan(html.indexOf("</h2>"));
  });

  it("wraps prose html in .prose", async () => {
    expect(await c.renderToString(Prose, { props: { html: "<p>x</p>" } })).toMatch(
      /class="[^"]*prose[^"]*"[^>]*><p>x<\/p>/,
    );
  });
});
