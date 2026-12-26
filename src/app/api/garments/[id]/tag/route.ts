import { json, withUser } from "@/lib/garments/http";
import { tagGarment } from "@/lib/garments/service";
import { getVisionProvider } from "@/lib/vision";

/** The AI call may take up to 50 s with retries. Must stay under the two-minute claim. */
export const maxDuration = 60;

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withUser(async (context) =>
    json({ garment: await tagGarment(context, id, { vision: getVisionProvider, dailyLimit: dailyLimit() }) }));
}

function dailyLimit(): number {
  const limit = Number.parseInt(process.env.AI_DAILY_LIMIT ?? "", 10);
  return Number.isNaN(limit) ? 50 : limit;
}
