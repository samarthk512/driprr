import { z } from "zod";
import { ServiceError, logFailure } from "@/lib/garments/errors";
import { json } from "@/lib/garments/http";
import { parse, withStore } from "@/lib/outfits/http";
import { getWeatherProvider } from "@/lib/weather";

const querySchema = z.object({ q: z.string().trim().min(2).max(80) });

export async function GET(request: Request) {
  return withStore(async () => {
    const { q } = parse(querySchema, { q: new URL(request.url).searchParams.get("q") });
    try {
      return json({ places: await getWeatherProvider().search(q) });
    } catch (error) {
      // An empty list would wrongly say that there is no such place.
      logFailure("search places", error);
      throw new ServiceError("internal", "We can't search for places right now. Please try again later.");
    }
  });
}
