import { z } from "zod";
import { SLOTS } from "@/lib/domain/outfit";
import { json } from "@/lib/garments/http";
import { checkDay, parse, withStoreAndId } from "@/lib/outfits/http";
import { swapChoices } from "@/lib/outfits/today";

const querySchema = z.object({ slot: z.enum(SLOTS) });

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withStoreAndId(params, "outfit", async (store, id) => {
    const query = new URL(request.url).searchParams;
    const { slot } = parse(querySchema, { slot: query.get("slot") });
    return json(await swapChoices({ store }, id, slot, checkDay(query.get("day"))));
  });
}
