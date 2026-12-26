import { noContent } from "@/lib/garments/http";
import { withStoreAndId } from "@/lib/outfits/http";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withStoreAndId(params, "feedback", async (store, id) => {
    await store.removeFeedback(id);
    return noContent();
  });
}
