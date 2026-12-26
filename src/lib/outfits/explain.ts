import "server-only";
import type { Outfit } from "@/lib/domain/outfit";
import { logFailure } from "@/lib/garments/errors";
import { findProblem } from "./check";
import { wordingFacts, type WordingFacts } from "./facts";
import { requireOutfit } from "./library";
import type { OutfitStore } from "./store";
import type { Writer } from "./writer";

export interface ExplainOptions {
  /** Called late, so a configuration problem is just another reason to keep the engine's text. */
  writer: () => Writer;
  dailyLimit: number;
}

/** Tries to put the reasons into nicer words. Whatever goes wrong, the outfit comes back with an explanation. */
export async function explainOutfit(store: OutfitStore, id: string, options: ExplainOptions): Promise<Outfit> {
  const outfit = await requireOutfit(store, id);
  try {
    if (!outfit.explanation_ai && outfit.outfit_items.length > 0 && await store.hasConsent()) {
      const facts = wordingFacts(outfit, await store.loadPlanWeather(id));
      const writer = options.writer();
      if (await store.useQuota(options.dailyLimit)) {
        const wording = await writeChecked(writer, facts);
        if (wording) await store.saveWording(id, outfit.explanation, wording);
      }
    }
  } catch (error) {
    logFailure("explain outfit", error);
  }
  return (await store.present([await requireOutfit(store, id)]))[0];
}

export async function writeChecked(writer: Writer, facts: WordingFacts): Promise<string | null> {
  const wording = (await writer.write(facts)).replace(/\s+/g, " ").trim().replace(/^["“](.*)["”]$/, "$1");
  const problem = findProblem(wording, facts);
  // Only the kind of problem: the word itself can come from the name of a garment.
  if (problem) console.warn(`[api] AI wording refused: ${problem.split(":")[0]}`);
  return problem ? null : wording;
}
