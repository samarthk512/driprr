import "server-only";
import { GeminiVisionProvider } from "./gemini";
import { MockVisionProvider } from "./mock";
import { VisionUnavailable, type VisionProvider } from "./types";

export * from "./types";

/** Picks the provider from the environment. The mock is never a silent stand-in for a missing key. */
export function getVisionProvider(): VisionProvider {
  const provider = process.env.VISION_PROVIDER || "gemini";
  if (provider === "mock") return new MockVisionProvider();
  if (provider !== "gemini") throw new VisionUnavailable("VISION_PROVIDER must be gemini or mock");
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new VisionUnavailable("GEMINI_API_KEY is not set");
  return new GeminiVisionProvider({ apiKey, model: process.env.GEMINI_MODEL || "gemini-flash-lite-latest" });
}
