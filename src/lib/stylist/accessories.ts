import { COLOUR, NEUTRAL, WEATHER } from "./config";
import type { Placed } from "./colour";
import { insulationOf, isRainHat, isSportsBag, isSunHat, isWarmHat, type Piece } from "./piece";
import { occasionFault } from "./rules";
import type { Context } from "./score";

const LEATHER: Record<string, string> = { brown: "brown", tan: "brown", black: "black" };

/**
 * At most one accessory, and only when there is a plain reason for it: cold, sun, rain, or a dress code. Returns null
 * rather than decorating.
 */
export function chooseAccessory(context: Context, placed: readonly Placed[]): Piece | null {
  const { conditions, occasion, learned } = context;
  const at = Object.fromEntries(placed.map(({ slot, piece }) => [slot, piece])) as Partial<Record<Placed["slot"], Piece>>;
  let best: { piece: Piece; value: number } | null = null;
  for (const piece of context.usable) {
    if (piece.home !== "accessory" || occasionFault(piece, "accessory", occasion, conditions)) continue;
    if ((learned.rejected.get(piece.id) ?? 0) > 0.5) continue;
    const need = usefulness(context, piece, at);
    if (need <= 0) continue;
    // Of two that help equally, take the one that goes with the clothes.
    let match = 0;
    for (const { slot, piece: other } of placed) if (slot !== "footwear") match += context.colour(piece, other);
    const value = need + 0.3 * (match / Math.max(1, placed.length - 1) - NEUTRAL);
    if (!best || value > best.value) best = { piece, value };
  }
  return best?.piece ?? null;
}

function usefulness(context: Context, piece: Piece, at: Partial<Record<Placed["slot"], Piece>>): number {
  const { conditions, occasion } = context;
  const { forecast, low, high, wet, windy, evening } = conditions;
  const gym = occasion === "gym";
  const dressed = occasion === "formal event" || occasion === "meeting" || occasion === "office" || occasion === "date";
  const cold = forecast && (low <= WEATHER.warmAccessoryBelow || (windy && low <= WEATHER.warmAccessoryWindyBelow));
  switch (piece.kind) {
    case "scarf": return cold && !gym && insulationOf(piece, "accessory") >= 0.1 ? 3 : 0;
    case "hat":
      if (cold && isWarmHat(piece)) return occasion === "formal event" ? 0 : gym ? 3 : 2.6;
      if (wet && !conditions.snow && isRainHat(piece) && !dressed) return 2;
      return forecast && high >= WEATHER.sunHatFrom && !wet && !evening && !dressed && !gym && occasion !== "party" && isSunHat(piece) ? 1.5 : 0;
    case "gloves": return cold ? 2.4 : 0;
    case "sunglasses":
      return forecast && high >= WEATHER.sunglassesFrom && !wet && !conditions.maybeWet && !evening && !gym && occasion !== "formal event" ? 1.6 : 0;
    case "tie": {
      const shirt = at.base?.kind === "shirt" && at.base.item.formality !== "casual";
      const plain = at.base?.item.pattern === "plain" || at.base?.item.pattern === null || piece.item.pattern === "plain";
      if (occasion !== "formal event" || !shirt || !plain) return 0;
      return context.colour(piece, at.base!) >= NEUTRAL && piece.item.main_colour !== at.base!.item.main_colour ? 3.2 : 0;
    }
    case "belt": {
      const { bottom, footwear } = at;
      const smartBottom = bottom?.kind === "trousers" || bottom?.kind === "chinos" || (bottom?.kind === "jeans" && occasion === "date");
      const leather = piece.item.main_colour ? LEATHER[piece.item.main_colour] : undefined;
      const matches = leather !== undefined && leather === LEATHER[footwear?.item.main_colour ?? ""];
      return dressed && smartBottom && matches ? 1 + (piece.item.main_colour === footwear?.item.main_colour ? COLOUR.sharedDetail : 0) : 0;
    }
    case "bag":
      if (gym) return isSportsBag(piece) ? 1 : 0;
      return (occasion === "travel" || occasion === "university") && piece.item.formality !== "formal" ? 0.9 : 0;
    default: return 0;
  }
}
