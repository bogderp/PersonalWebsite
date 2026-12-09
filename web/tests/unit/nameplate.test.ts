import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import Nameplate from "../../src/components/Nameplate.astro";
import type { Contact, Nameplate as Plate } from "../../src/content/schemas";

let c: AstroContainer;
beforeAll(async () => {
  c = await AstroContainer.create();
});

const plate: Plate = { model: "Test Unit", serial: "SN 0042", rated: "Senior", location: "Chicago" };
const contact: Contact = {
  email: "a@example.com",
  linkedin: "https://www.linkedin.com/in/example",
  github: "https://github.com/example",
};
const render = (Component: typeof Nameplate, props: { plate: Plate; contact: Contact }) =>
  c.renderToString(Component, { props });

describe("Nameplate", () => {
  it("sets the four plate fields as a description list", async () => {
    const html = await render(Nameplate, { plate, contact });
    for (const [dt, dd] of [
      ["Model", plate.model],
      ["Serial", plate.serial],
      ["Rated", plate.rated],
      ["Location", plate.location],
    ])
      expect(html).toMatch(new RegExp(`<dt[^>]*>${dt}</dt>\\s*<dd[^>]*>${dd}</dd>`));
  });
  it("links email, LinkedIn, GitHub and the resume without arrows", async () => {
    const html = await render(Nameplate, { plate, contact });
    expect(html).toContain(`href="mailto:${contact.email}"`);
    expect(html).toContain(`href="${contact.linkedin}"`);
    expect(html).toContain(`href="${contact.github}"`);
    expect(html).toContain('href="/resume.pdf"');
    expect(html).not.toMatch(/→|&rarr;/);
  });
  it("is headed Contact", async () => {
    expect(await render(Nameplate, { plate, contact })).toMatch(/<h2[^>]*>Contact<\/h2>/);
  });
});
