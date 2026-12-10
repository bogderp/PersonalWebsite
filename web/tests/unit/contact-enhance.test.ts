// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { enhance } from "../../src/contact/enhance";

const FORM = `
<form id="contact" method="post" action="/api/contact">
  <input name="name" value="Ada Example" />
  <input name="email" type="email" value="ada@example.com" />
  <textarea name="message">Hello there, this is long enough.</textarea>
  <input name="website" value="" />
  <input type="hidden" name="return" value="/about" />
  <input type="hidden" name="elapsed" value="" />
  <div id="contact-status" aria-live="polite" data-status></div>
  <template data-state="sent"><p>Sent</p></template>
  <template data-state="invalid"><p>Check the fields.</p></template>
  <template data-state="limited"><p>Too many</p></template>
  <template data-state="offline"><p>Offline <a href="https://www.linkedin.com/in/x">LinkedIn</a></p></template>
  <button type="submit">Send</button>
</form>`;

const reply = (status: number, body: unknown) =>
  Promise.resolve(
    new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );

const text = (form: HTMLFormElement) => form.querySelector("[data-status]")!.textContent!.trim();

const fire = (form: HTMLFormElement) =>
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));

async function submit(form: HTMLFormElement) {
  fire(form);
  await vi.waitFor(() => expect(form.querySelector("button")!.hasAttribute("aria-disabled")).toBe(false));
}

let form: HTMLFormElement;
const mount = () => {
  document.body.innerHTML = FORM;
  form = document.querySelector("form")!;
};
beforeEach(mount);

describe("contact enhance", () => {
  it("sends JSON with elapsed and shows sent", async () => {
    const fetchFn = vi.fn(() => reply(200, { status: "sent" }));
    enhance(form, fetchFn as unknown as typeof fetch);
    await submit(form);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/contact");
    expect((init.headers as Record<string, string>).accept).toBe("application/json");
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ name: "Ada Example", email: "ada@example.com", return: "/about" });
    expect(typeof body.elapsed).toBe("number");
    expect(text(form)).toBe("Sent");
  });

  it("marks invalid fields", async () => {
    enhance(form, (() => reply(422, { status: "invalid", fields: ["email", "message"] })) as never);
    await submit(form);
    expect(form.querySelector("[name=email]")!.getAttribute("aria-invalid")).toBe("true");
    expect(form.querySelector("[name=message]")!.getAttribute("aria-invalid")).toBe("true");
    expect(form.querySelector("[name=name]")!.hasAttribute("aria-invalid")).toBe(false);
    expect(form.querySelector("[name=email]")!.getAttribute("aria-describedby")).toBe("contact-status");
    expect(text(form)).toBe("Check the fields.");
  });

  it("shows offline on a network error and on 503", async () => {
    enhance(form, (() => Promise.reject(new TypeError("fetch failed"))) as never);
    await submit(form);
    expect(text(form)).toContain("Offline");

    mount();
    enhance(form, (() => reply(503, { status: "unavailable" })) as never);
    await submit(form);
    expect(text(form)).toContain("Offline");
  });

  it("shows offline when the reply is not JSON", async () => {
    enhance(form, (() => reply(200, "<html>proxy</html>")) as never);
    await submit(form);
    expect(text(form)).toContain("Offline");
  });

  it("shows limited on 429", async () => {
    enhance(form, (() => reply(429, { status: "limited" })) as never);
    await submit(form);
    expect(text(form)).toBe("Too many");
  });

  it("marks the button aria-disabled while sending, ignores a second submit, clears stale marks", async () => {
    let release!: (r: Response) => void;
    const pending = new Promise<Response>((r) => (release = r));
    const fetchFn = vi.fn(() => pending);
    form.querySelector("[name=email]")!.setAttribute("aria-invalid", "true");
    enhance(form, fetchFn as never);
    fire(form);
    fire(form);
    const button = form.querySelector("button")!;
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.disabled).toBe(false);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(form.querySelector("[name=email]")!.hasAttribute("aria-invalid")).toBe(false);
    release(new Response('{"status":"sent"}', { headers: { "content-type": "application/json" } }));
    await vi.waitFor(() => expect(button.hasAttribute("aria-disabled")).toBe(false));
  });
});
