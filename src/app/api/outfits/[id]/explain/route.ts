import { json } from "@/lib/garments/http";
import { explainOutfit } from "@/lib/outfits/explain";
import { withStoreAndId } from "@/lib/outfits/http";
import { getWriter } from "@/lib/outfits/writer";

/** The AI call may take up to 20 s with retries. */
export const maxDuration = 30;

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withStoreAndId(params, "outfit", async (store, id) =>
    json({ outfit: await explainOutfit(store, id, { writer: getWriter, dailyLimit: dailyLimit() }) }));
}

/** Shared with tagging: one allowance for all AI calls. */
function dailyLimit(): number {
  const limit = Number.parseInt(process.env.AI_DAILY_LIMIT ?? "", 10);
  return Number.isNaN(limit) ? 50 : limit;
}
