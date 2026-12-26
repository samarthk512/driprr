import { z } from "zod";
import { json } from "@/lib/garments/http";
import { parse, withStore } from "@/lib/outfits/http";
import { listOutfits } from "@/lib/outfits/library";

const querySchema = z.object({ view: z.enum(["saved", "worn"]) });

export async function GET(request: Request) {
  return withStore(async (store) => {
    const { view } = parse(querySchema, { view: new URL(request.url).searchParams.get("view") });
    return json({ outfits: await listOutfits(store, view) });
  });
}
