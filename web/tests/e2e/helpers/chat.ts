import type { Page } from "../fixtures";

export const frame = (name: string, data: object) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
export const json = (outcome: string, extra: object = {}) => ({ outcome, ...extra });

// The page gets a hand-fed response body, so a spec can assert the DOM between two chunks.
export async function controlStream(page: Page) {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    const enc = new TextEncoder();
    let ctrl: ReadableStreamDefaultController<Uint8Array>;
    Object.assign(window, {
      __chat: { ready: () => !!ctrl, push: (s: string) => ctrl.enqueue(enc.encode(s)), close: () => ctrl.close() },
    });
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.endsWith("/api/chat") || init?.method !== "POST") return real(input, init);
      const body = new ReadableStream<Uint8Array>({ start: (c) => void (ctrl = c) });
      return Promise.resolve(new Response(body, { headers: { "content-type": "text/event-stream" } }));
    };
  });
}
// The stream exists only after the first send has created the conversation.
export const push = async (page: Page, s: string) => {
  await page.waitForFunction(() => (window as never as { __chat: { ready(): boolean } }).__chat.ready());
  await page.evaluate((x) => (window as never as { __chat: { push(s: string): void } }).__chat.push(x), s);
};

export async function stubStart(page: Page) {
  let n = 0;
  await page.route("**/api/chat/challenge", (r) =>
    r.fulfill({ json: { challenge_id: `ch-${++n}`, nonce: "n", bits: 1, expires_in: 120 } }),
  );
  await page.route("**/api/chat/conversation", (r) => r.fulfill({ json: { conversation_id: "conv-1" } }));
}

