import type { OutfitItems, StylistInput, SuggestedOutfit } from "@/lib/domain/outfit";
import { createContext } from "./score";
import { evaluateIn } from "./suggest";

export { slotFor } from "./piece";
export { suggest, swapOptions } from "./suggest";

/** Scores and explains a combination the user put together. It keeps the clothes as they are, whatever is wrong with them. */
export function evaluate(input: StylistInput, items: OutfitItems): SuggestedOutfit {
  return evaluateIn(createContext(input), items);
}
