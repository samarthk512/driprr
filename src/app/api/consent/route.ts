import { noContent, withUser } from "@/lib/garments/http";
import { giveConsent } from "@/lib/garments/service";

export async function POST() {
  return withUser(async (context) => {
    await giveConsent(context);
    return noContent();
  });
}
