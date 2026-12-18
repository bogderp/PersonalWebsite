import type { ChatEvent } from "./types";

export type Thinking = { start(host: HTMLElement): void; onEvent(e: ChatEvent): void; stop(): void };

let host: HTMLElement | null = null;

// The default and the reduced-motion fallback; the animated one (Task 20) replaces it through mountChat's deps.
export const textThinking: Thinking = {
  start(h) {
    host = h;
    h.textContent = h.dataset.label ?? "";
  },
  onEvent(e) {
    if (e.type === "text" && host) host.textContent = "";
  },
  stop() {
    if (host) host.textContent = "";
    host = null;
  },
};
