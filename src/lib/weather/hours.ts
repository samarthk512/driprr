import type { HourRange, Occasion, Place } from "@/lib/domain/outfit";

const DAYTIME: HourRange = { from: 8, to: 20 };
const EVENING: HourRange = { from: 17, to: 24 };
const EVENING_OCCASIONS: readonly Occasion[] = ["date", "party"];
const MIN_HOURS = 2;

/** The hours the user is likely to be out. Late in the evening `to` can be 25, meaning 1 a.m. the next day. */
export function hoursOut(occasion: Occasion, currentHour: number): HourRange {
  const usual = EVENING_OCCASIONS.includes(occasion) ? EVENING : DAYTIME;
  const from = Math.max(usual.from, currentHour);
  return usual.to - from < MIN_HOURS ? { from: currentHour, to: currentHour + MIN_HOURS } : { from, to: usual.to };
}

/** One decimal is about 10 km: enough for a forecast, too coarse to find a home. */
export function roundPlace(place: Place): Place {
  return { ...place, latitude: roundTo1(place.latitude), longitude: roundTo1(place.longitude) };
}

/** Adding 0 turns -0 into 0. */
export const roundTo1 = (value: number) => Math.round(value * 10) / 10 + 0;

export function addDays(day: string, count: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);
}
