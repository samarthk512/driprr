import { feedbackRequestSchema } from "@/lib/domain/outfit";
import { json, readJson } from "@/lib/garments/http";
import { checkDay, parse, withStoreAndId } from "@/lib/outfits/http";
import { giveFeedback } from "@/lib/outfits/library";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withStoreAndId(params, "outfit", async (store, id) => {
    const body = parse(feedbackRequestSchema, await readJson(request));
    checkDay(body.day);
    return json({ feedback_id: await giveFeedback(store, id, body) }, 201);
  });
}
