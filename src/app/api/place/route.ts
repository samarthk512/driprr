import { placeSchema } from "@/lib/domain/outfit";
import { json, noContent, readJson } from "@/lib/garments/http";
import { parse, withStore } from "@/lib/outfits/http";
import { setPlace } from "@/lib/outfits/library";

export async function GET() {
  return withStore(async (store) => json({ place: await store.loadPlace() }));
}

export async function PUT(request: Request) {
  return withStore(async (store) => {
    await setPlace(store, parse(placeSchema, await readJson(request)));
    return noContent();
  });
}

export async function DELETE() {
  return withStore(async (store) => {
    await setPlace(store, null);
    return noContent();
  });
}
