import { z } from "zod";
import { daySchema } from "@/lib/domain/outfit";
import { json, readJson } from "@/lib/garments/http";
import { anyDay, checkDay, parse, withStoreAndId } from "@/lib/outfits/http";
import { markWorn, unmarkWorn } from "@/lib/outfits/library";

type Params = { params: Promise<{ id: string }> };

const bodySchema = z.object({ day: daySchema }).strict();

export async function PUT(request: Request, { params }: Params) {
  return withStoreAndId(params, "outfit", async (store, id) => {
    const { day } = parse(bodySchema, await readJson(request));
    return json({ outfit: await markWorn(store, id, checkDay(day)) });
  });
}

export async function DELETE(request: Request, { params }: Params) {
  return withStoreAndId(params, "outfit", async (store, id) => {
    const day = anyDay(new URL(request.url).searchParams.get("day"));
    return json({ outfit: await unmarkWorn(store, id, day) });
  });
}
