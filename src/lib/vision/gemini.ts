import type { AiResult } from "@/lib/domain/garment";
import { GeminiChat, type GeminiOptions } from "./gemini-chat";
import { parseAiResult } from "./parse";
import { RESPONSE_SCHEMA, SYSTEM_PROMPT, USER_PROMPT } from "./prompt";
import type { VisionProvider } from "./types";

export { retryDelaySeconds, type GeminiOptions } from "./gemini-chat";

export class GeminiVisionProvider implements VisionProvider {
  private readonly chat: GeminiChat;
  private readonly now: () => number;

  constructor(options: GeminiOptions) {
    this.chat = new GeminiChat(options);
    this.now = options.now ?? Date.now;
  }

  async tagGarment(image: Uint8Array, mime: string): Promise<AiResult> {
    const dataUri = `data:${mime};base64,${Buffer.from(image).toString("base64")}`;
    const { content, model } = await this.chat.complete({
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
    });
    return parseAiResult(content, model, new Date(this.now()).toISOString());
  }
}
