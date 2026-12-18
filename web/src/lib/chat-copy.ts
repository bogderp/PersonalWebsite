import { getCollection, getEntry } from "astro:content";
import { sortAsk } from "./ask";

/** The JSON the chat island reads from `data-copy`; shared by /agents and /ask. */
export async function chatCopyJson(): Promise<string> {
  const { status, outcomes, terms, chat, contact } = (await getEntry("askAgent", "ask-agent"))!.data;
  const suggest = sortAsk(await getCollection("ask")).slice(0, 2).map((q) => ({ question: q.data.question, answer: q.data.answer }));
  return JSON.stringify({ status, outcomes, terms, chat, suggest, close: contact.close });
}
