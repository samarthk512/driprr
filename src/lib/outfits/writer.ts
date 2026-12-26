import "server-only";
import { GeminiChat } from "@/lib/vision/gemini-chat";
import { VisionUnavailable } from "@/lib/vision/types";
import type { WordingFacts } from "./facts";
import { buildMessages } from "./prompt";

/** Puts an outfit's reasons into better words. The result is not trusted: see check.ts. */
export interface Writer {
  write(facts: WordingFacts): Promise<string>;
}

const ATTEMPT_TIMEOUT_MS = 10_000;
/** Must stay below maxDuration of the explain route. */
const TOTAL_BUDGET_MS = 20_000;

/** The same key and model as tagging. With VISION_PROVIDER=mock there is no AI wording at all. */
export function getWriter(): Writer {
  const provider = process.env.VISION_PROVIDER || "gemini";
  if (provider !== "gemini") throw new VisionUnavailable("AI wording needs VISION_PROVIDER=gemini");
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new VisionUnavailable("GEMINI_API_KEY is not set");
  const chat = new GeminiChat({
    apiKey, model: process.env.GEMINI_MODEL || "gemini-flash-lite-latest",
    attemptTimeoutMs: ATTEMPT_TIMEOUT_MS, totalBudgetMs: TOTAL_BUDGET_MS,
  });
  return { write: async (facts) => (await chat.complete({ messages: buildMessages(facts) })).content };
}
