import { todayRequestSchema } from "@/lib/domain/outfit";
import { json, readJson } from "@/lib/garments/http";
import { checkDay, parse, withStore } from "@/lib/outfits/http";
import { planToday } from "@/lib/outfits/today";
import { getWeatherProvider } from "@/lib/weather";

export async function POST(request: Request) {
  return withStore(async (store) => {
    const body = parse(todayRequestSchema, await readJson(request));
    checkDay(body.day);
    return json(await planToday({ store, weather: getWeatherProvider }, body));
  });
}
