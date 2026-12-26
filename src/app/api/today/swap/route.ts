import { swapRequestSchema } from "@/lib/domain/outfit";
import { json, readJson } from "@/lib/garments/http";
import { checkDay, parse, withStore } from "@/lib/outfits/http";
import { swapInPlan } from "@/lib/outfits/today";

export async function POST(request: Request) {
  return withStore(async (store) => {
    const body = parse(swapRequestSchema, await readJson(request));
    checkDay(body.day);
    return json(await swapInPlan({ store }, body));
  });
}
