// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parse } from "yaml";
import { buildMessage, openContactModal } from "../../src/contact/modal";

const copy = parse(
  readFileSync(resolve(process.cwd(), "../content/example/ask-agent.yaml"), "utf8"),
) as { terms: { contact: string }; contact: { prefill_note: string; include_conversation: string; close: string } };

// Mirrors ContactModal.astro: the copy comes from the file, not from literals here.
const TPL = `
<template id="contact-modal-tpl">
  <button type="button" data-close aria-label="${copy.contact.close}"><span aria-hidden="true">×</span></button>
  <h2 id="cm-title">${copy.terms.contact}</h2>
  <p data-note>${copy.contact.prefill_note}</p>
  <div data-include-row>
    <span role="checkbox" tabindex="0" aria-checked="false" data-sw-checkbox data-include data-id="cm-include" aria-label="${copy.contact.include_conversation}"><input data-sw-checkbox-input hidden /></span>
    <label for="cm-include">${copy.contact.include_conversation}</label>
  </div>
  <form id="cm-contact" method="post" action="/api/contact">
    <input name="name" value="Ada Example" />
    <input name="email" type="email" value="ada@example.com" />
    <textarea id="cm-contact-message" name="message" minlength="10"></textarea>
    <input name="website" value="" />
    <input type="hidden" name="source" value="chat" />
    <input type="hidden" name="elapsed" value="" />
    <div id="cm-contact-status" aria-live="polite" data-status></div>
    <template data-state="sent"><p>Sent</p></template>
    <template data-state="invalid"><p>Check</p></template>
    <template data-state="limited"><p>Limited</p></template>
    <template data-state="offline"><p>Offline</p></template>
    <button type="submit">Send</button>
  </form>
</template>`;

const reply = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

const dialog = () => document.querySelector("dialog")!;
const message = () => dialog().querySelector<HTMLTextAreaElement>("textarea")!;
const include = () => dialog().querySelector<HTMLElement>("[data-include]")!;
const opened = () => vi.waitFor(() => expect(document.querySelector("dialog")).not.toBeNull());
const submit = () => dialog().querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
const posted = (fn: ReturnType<typeof vi.fn>) => JSON.parse((fn.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);

beforeEach(() => {
  document.body.innerHTML = `<button id="opener">open</button>${TPL}`;
  // jsdom has no modal dialog support.
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});
afterEach(() => vi.unstubAllGlobals());

describe("buildMessage", () => {
  it("returns only the prefill when include is false", () => {
    expect(buildMessage("What do you build?", "Q: a\nA: b", false)).toBe("What do you build?");
  });

  it("keeps the newest transcript lines and never exceeds 5000 characters", () => {
    const transcript = Array.from({ length: 400 }, (_, i) => `line ${i} ${"x".repeat(30)}`).join("\n");
    const out = buildMessage("What do you build?", transcript, true);
    expect(out.length).toBeLessThanOrEqual(5000);
    expect(out).toContain("line 399");
    expect(out).not.toContain("line 0 ");
    expect(out.startsWith("What do you build?")).toBe(true);
  });

  it("honours a smaller cap", () => {
    expect(buildMessage("Hello there friend", "a\nb\nc\nd\ne\nf", true, 30).length).toBeLessThanOrEqual(30);
  });

  it("is at least 10 characters when the prefill is shorter (pads with the note)", () => {
    const out = buildMessage("Hi", "", false, 5000, copy.contact.prefill_note);
    expect(out.length).toBeGreaterThanOrEqual(10);
    expect(out.startsWith("Hi")).toBe(true);
  });

  it("leaves an empty prefill empty", () => {
    expect(buildMessage("", "", false, 5000, "note")).toBe("");
  });
});

describe("openContactModal", () => {
  it("the include box is unchecked by default and the note text comes from the copy file", async () => {
    void openContactModal({ source: "chat", prefill: "What do you build?", transcript: "Q: a\nA: b" });
    await opened();
    expect(include().getAttribute("aria-checked")).toBe("false");
    expect(dialog().textContent).toContain(copy.contact.prefill_note);
    expect(dialog().textContent).toContain(copy.contact.include_conversation);
    expect(message().value).toBe("What do you build?");
  });

  it("checking the box adds the transcript and unchecking removes it, keeping edits", async () => {
    void openContactModal({ source: "chat", prefill: "What do you build?", transcript: "Q: a\nA: b" });
    await opened();
    message().value = "What do you build? Edited.";
    include().click();
    expect(message().value).toContain("Edited.");
    expect(message().value).toContain("A: b");
    include().click();
    expect(message().value).toBe("What do you build? Edited.");
  });

  it("the posted JSON carries source 'chat' and the elapsed value", async () => {
    const fetchFn = vi.fn(() => reply(200, { status: "sent" }));
    vi.stubGlobal("fetch", fetchFn);
    void openContactModal({ source: "chat", prefill: "What do you build, exactly?" });
    submit();
    await vi.waitFor(() => expect(fetchFn).toHaveBeenCalled());
    const body = posted(fetchFn);
    expect(body.source).toBe("chat");
    expect(typeof body.elapsed).toBe("number");
    expect(body.message).toBe("What do you build, exactly?");
  });

  it("a 429 shows the limited state; the form keeps its text", async () => {
    vi.stubGlobal("fetch", vi.fn(() => reply(429, { status: "limited" })));
    void openContactModal({ source: "chat", prefill: "What do you build, exactly?" });
    submit();
    await vi.waitFor(() => expect(dialog().querySelector("[data-status]")!.textContent).toContain("Limited"));
    expect(message().value).toBe("What do you build, exactly?");
  });

  it("openContactModal({ source: 'chat' }) with no prefill and no transcript opens an empty form with the include box hidden and posts source 'chat'", async () => {
    const fetchFn = vi.fn(() => reply(200, { status: "sent" }));
    vi.stubGlobal("fetch", fetchFn);
    void openContactModal({ source: "chat" });
    expect(message().value).toBe("");
    expect(dialog().querySelector<HTMLElement>("[data-include-row]")!.hidden).toBe(true);
    message().value = "A long enough message.";
    submit();
    await vi.waitFor(() => expect(fetchFn).toHaveBeenCalled());
    expect(posted(fetchFn).source).toBe("chat");
  });

  it("closing removes the dialog, resolves, and returns focus", async () => {
    const opener = document.getElementById("opener")!;
    opener.focus();
    const done = openContactModal({ source: "chat" });
    dialog().close();
    await done;
    expect(document.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});

describe("close button", () => {
  it("closes the dialog and returns focus to the opener", async () => {
    const opener = document.getElementById("opener")!;
    opener.focus();
    const done = openContactModal({ source: "chat" });
    dialog().querySelector<HTMLButtonElement>("[data-close]")!.click();
    await done;
    expect(document.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});
