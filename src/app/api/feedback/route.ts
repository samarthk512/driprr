import { noContent } from "@/lib/garments/http";
import { withStore } from "@/lib/outfits/http";

export async function DELETE() {
  return withStore(async (store) => {
    await store.clearFeedback();
    return noContent();
  });
}
