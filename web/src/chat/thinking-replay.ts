import type { ChatClient } from "./client";
import type { ChatEvent, ChatStatus } from "./types";

const IDS = ["roles", "factory-briefing", "platform", "agents", "handoffs", "checks", "briefings", "tooling"];
const ANSWER =
  "Bogdan builds agent-driven systems end to end. At the factory he led the platform work, wiring briefings, roles and tooling so a small team of agents could ship real features with a human reviewing. The pattern he keeps coming back to is narrow roles, explicit handoffs and checks that never depend on timing.";
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Dev stand-in for the chat service (`?thinking=replay`): the spike's timeline, with a random wait so the pulled notes vary. */
export function replayClient(): ChatClient {
  const status: ChatStatus = { state: "available", limits: { msg_max_chars: 500, turns_per_conv: 10, convs_per_visitor_day: 5 } };
  const client = {
    status: async () => status,
    start: async () => "replay",
    async *send(): AsyncGenerator<ChatEvent> {
      const wait = 2500 + Math.random() * 4500;
      let t = 0;
      const at = async (ms: number) => {
        await sleep(Math.max(0, ms - t));
        t = Math.max(t, ms);
      };
      const ids: string[] = [];
      for (let s = 500; s <= wait - 300 && ids.length < IDS.length; s += 700 + Math.random() * 200) {
        await at(s);
        ids.push(IDS[ids.length]!);
        yield { type: "source", doc_id: ids.at(-1)!, title: ids.at(-1)! };
      }
      await at(wait);
      const words = ANSWER.split(/(?<= )/);
      for (let i = 0; i < words.length; i += 2) {
        yield { type: "text", delta: words.slice(i, i + 2).join("") };
        await sleep(60);
      }
      yield { type: "sources", doc_ids: ids };
      yield { type: "done", message_id: "replay", refusal: false };
    },
  };
  return client as unknown as ChatClient;
}
