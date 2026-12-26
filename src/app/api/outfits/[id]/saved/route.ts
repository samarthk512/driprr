import { z } from "zod";
import { json, readJson } from "@/lib/garments/http";
import { parse, withStoreAndId } from "@/lib/outfits/http";
import { saveOutfit, unsaveOutfit } from "@/lib/outfits/library";

type Params = { params: Promise<{ id: string }> };

/** Without a name, the one it has stays. Null removes it. */
const bodySchema = z.object({ name: z.string().trim().min(1).max(80).nullable().optional() }).strict();

export async function PUT(request: Request, { params }: Params) {
  return withStoreAndId(params, "outfit", async (store, id) => {
    const { name } = parse(bodySchema, await readJson(request, {}));
    return json({ outfit: await saveOutfit(store, id, name) });
  });
}

export async function DELETE(_request: Request, { params }: Params) {
  return withStoreAndId(params, "outfit", async (store, id) => json({ outfit: await unsaveOutfit(store, id) }));
}
