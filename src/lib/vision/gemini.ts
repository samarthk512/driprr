import { z } from "zod";
import type { AiResult } from "@/lib/domain/garment";
import { parseAiResult } from "./parse";
import { RESPONSE_SCHEMA, SYSTEM_PROMPT, USER_PROMPT } from "./prompt";
import { VisionBadResponse, VisionRateLimited, VisionUnavailable, type VisionProvider } from "./types";

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const FALLBACK_MODEL = "gemini-flash-latest";
const ATTEMPT_TIMEOUT_MS = 30_000;
/** For all attempts together. Must stay below maxDuration of the tag route and the two-minute claim. */
const TOTAL_BUDGET_MS = 50_000;
const MIN_ATTEMPT_MS = 5_000;
const DEFAULT_RETRY_SECONDS = 30;
/** Google suggests a short delay even when the daily allowance is gone, so do not trust it then. */
const DAILY_RETRY_SECONDS = 3600;

const completionSchema = z.object({
  choices: z.array(z.object({
    finish_reason: z.string().nullish(),
    message: z.object({ content: z.string().nullish() }).nullish(),
  })).min(1),
});

export interface GeminiOptions {
  apiKey: string;
  model: string;
  fallbackModel?: string;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

/** Overload or a slow answer: worth another attempt. Never leaves this file. */
class Transient extends Error {}
class ModelMissing extends Error {}

export class GeminiVisionProvider implements VisionProvider {
  private readonly fetch: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;

  constructor(private readonly options: GeminiOptions) {
    this.fetch = options.fetch ?? fetch;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.now = options.now ?? Date.now;
  }

  async tagGarment(image: Uint8Array, mime: string): Promise<AiResult> {
    const dataUri = `data:${mime};base64,${Buffer.from(image).toString("base64")}`;
    const { model, fallbackModel = FALLBACK_MODEL } = this.options;
    const attempts = [
      { model, waitMs: 0 },
      { model, waitMs: 1_000 },
      { model: fallbackModel, waitMs: 1_500 },
    ];
    const deadline = this.now() + TOTAL_BUDGET_MS;
    let missing: string | null = null;
    let reason = "no attempt was made";

    for (const attempt of attempts) {
      if (attempt.model === missing) continue;
      if (attempt.waitMs) await this.sleep(attempt.waitMs);
      const remaining = deadline - this.now();
      if (remaining < MIN_ATTEMPT_MS) break;
      try {
        const content = await this.ask(attempt.model, dataUri, Math.min(remaining, ATTEMPT_TIMEOUT_MS));
        return parseAiResult(content, attempt.model, new Date(this.now()).toISOString());
      } catch (error) {
        if (error instanceof ModelMissing) missing = attempt.model;
        else if (!(error instanceof Transient)) throw error;
        reason = error.message;
      }
    }
    throw new VisionUnavailable(`Gemini did not answer: ${reason}`);
  }

  private async ask(model: string, dataUri: string, timeoutMs: number): Promise<string> {
    let status: number;
    let headers: Headers;
    let body: string;
    try {
      const response = await this.fetch(ENDPOINT, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.options.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            {
              role: "user",
              content: [
                { type: "text", text: USER_PROMPT },
                { type: "image_url", image_url: { url: dataUri } },
              ],
            },
          ],
          response_format: { type: "json_schema", json_schema: { name: "garment", strict: true, schema: RESPONSE_SCHEMA } },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      ({ status, headers } = response);
      // Inside the try: the timeout also covers a body that stalls.
      body = await response.text();
    } catch (error) {
      throw new Transient(error instanceof Error && error.name === "TimeoutError" ? "timed out" : "network error");
    }

    if (status === 429) throw new VisionRateLimited(retryDelaySeconds(headers, body));
    if (status === 404) throw new ModelMissing(`HTTP 404 for model ${model}`);
    if (status >= 500) throw new Transient(`HTTP ${status}`);
    // The body can echo the request, so only the status goes into the message.
    if (status !== 200) throw new VisionUnavailable(`Gemini refused the request: HTTP ${status}`);
    return readContent(body);
  }
}

function readContent(body: string): string {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    throw new VisionBadResponse("The reply was not JSON");
  }
  const completion = completionSchema.safeParse(json);
  if (!completion.success) throw new VisionBadResponse("The reply was not a chat completion");
  const { finish_reason, message } = completion.data.choices[0];
  if (finish_reason && finish_reason !== "stop") throw new VisionBadResponse(`The answer ended early: ${finish_reason}`);
  if (!message?.content) throw new VisionBadResponse("The answer was empty");
  return message.content;
}

/** Reads Google's RetryInfo ("retryDelay": "12.5s"), the message text, or the Retry-After header. */
export function retryDelaySeconds(headers: Headers, body: string): number {
  if (/PerDay/i.test(body)) return DAILY_RETRY_SECONDS;
  const found =
    /"retryDelay"\s*:\s*"([\d.]+)s"/.exec(body)?.[1] ??
    /retry in ([\d.]+)\s*s/i.exec(body)?.[1] ??
    headers.get("retry-after");
  const seconds = Math.ceil(Number(found));
  return seconds > 0 ? Math.min(seconds, DAILY_RETRY_SECONDS) : DEFAULT_RETRY_SECONDS;
}
