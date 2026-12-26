import type { Reason, ScorePart, Slot } from "@/lib/domain/outfit";
import { isAccent, NEUTRALS, type Placed } from "./colour";
import { atHigh, atLow, comfortableAt, onceWarm } from "./conditions";
import { OCCASION_RULES, REASONS, WEATHER } from "./config";
import { likedTogether } from "./learning";
import { insulationOf, type Piece } from "./piece";
import { blazerIsDress } from "./rules";
import { daily, type Assessment, type Context } from "./score";
import { distinctNames, mention, naming } from "./words";

/** A sentence that could be said, how much it matters, and the garments it names. */
interface Candidate { part: ScorePart; topic: string; strength: number; text: string; about: Piece[] }

const the = (piece: Piece) => `the ${mention(piece).text}`;

/**
 * Up to three true sentences, strongest first. Each is built only from facts that are known, never from a gap, and never
 * praises a garment for a rule it breaks.
 */
export function reasonsFor(context: Context, placed: readonly Placed[], assessment: Assessment): Reason[] {
  const faulty = new Set(assessment.broken.flatMap((rule) => ("piece" in rule ? [rule.piece.id] : [])));
  const sound = placed.filter(({ piece }) => !faulty.has(piece.id));
  const candidates = [
    ...weatherReasons(context, sound, assessment),
    ...occasionReasons(context, sound),
    ...colourReasons(context, placed, assessment),
    ...rotationReasons(context, placed),
    ...preferenceReasons(context, placed),
    ...fitReasons(placed),
  ].filter(({ about }) => !about.some((piece) => faulty.has(piece.id)) && (about.length < 2 || distinctNames(about)));

  const chosen: Candidate[] = [];
  const named = new Set<string>();
  while (chosen.length < REASONS.max) {
    let best: { candidate: Candidate; value: number } | null = null;
    for (const candidate of candidates) {
      if (chosen.some((c) => c.topic === candidate.topic)) continue;
      if (chosen.some((c) => c.part === candidate.part && candidate.about.every((piece) => c.about.includes(piece)))) continue;
      const repeats = candidate.about.filter((piece) => named.has(piece.id)).length;
      // Saying a third thing about the same two garments adds nothing.
      if (repeats === candidate.about.length && repeats > 1 && candidate.strength < 0.7) continue;
      const value = candidate.strength - 0.12 * repeats;
      if (!best || value > best.value) best = { candidate, value };
    }
    if (!best || (chosen.length === 2 && best.value < REASONS.thirdFrom)) break;
    chosen.push(best.candidate);
    for (const piece of best.candidate.about) named.add(piece.id);
  }
  return chosen.map(({ part, text }) => ({ part, text }));
}

type BySlot = Partial<Record<Slot, Piece>>;
const bySlot = (placed: readonly Placed[]): BySlot => Object.fromEntries(placed.map(({ slot, piece }) => [slot, piece]));

function weatherReasons(context: Context, placed: readonly Placed[], { warmth, broken }: Assessment): Candidate[] {
  const { weather, conditions } = context;
  if (!weather) return [];
  const { base, mid, outerwear, bottom, footwear, accessory } = bySlot(placed);
  const found: Candidate[] = [];
  // Warmth, rain or snow, and wind are separate subjects; two sentences on one of them would repeat themselves.
  const say = (topic: "warmth" | "wet" | "wind", strength: number, about: Piece[], text: string) =>
    found.push({ part: "weather", topic, strength, about, text });
  const chilly = broken.some((rule) => rule.rule === "tooCold" || rule.rule === "noOuterwear" || rule.rule === "bareInCold");
  const { low, high, wet, snow } = conditions;
  const outer = outerwear?.kind ? outerwear : undefined;
  const middle = mid?.kind ? mid : undefined;
  const inOuter = outer ? insulationOf(outer, "outerwear") : 0;
  const inMid = middle ? insulationOf(middle, "mid") : 0;
  const total = placed.reduce((sum, { slot, piece }) => sum + insulationOf(piece, slot), 0);

  // A layer for the cool hours that comes off for the warm ones.
  const keepOuter = wet || (outer?.kind === "blazer" && blazerIsDress(context.occasion, high));
  const layers = [outer && !keepOuter ? outer : undefined, middle].filter((p): p is Piece => p !== undefined)
    .filter((piece) => (piece === outer ? inOuter : inMid) >= 0.25);
  if (!chilly && weather.feels_max - weather.feels_min >= REASONS.warmsUpBy) {
    const off = layers.filter((piece) => comfortableAt(total - (piece === outer ? inOuter : inMid)) > low + 2 && high > warmth.all + 2);
    for (const piece of off) {
      const name = naming([piece]);
      const strength = piece === outer || !outer ? 0.95 : 0.9;
      // With a real gap left at the coldest hour, "keeps you warm" would be too much to promise.
      const does = warmth.all <= low + 8 ? name.verb("keeps you warm", "keep you warm") : name.verb("takes the chill off", "take the chill off");
      say("warmth", strength, [piece], `${name.the} ${does} ${atLow(weather)} and ${name.verb("comes", "come")} off ${onceWarm(weather)}.`);
    }
  }

  if (low <= WEATHER.outerwearBelow + 3 && outer && (inOuter >= 0.25 || middle)) {
    const scarf = accessory && ["scarf", "hat", "gloves"].includes(accessory.kind ?? "") ? accessory : undefined;
    const warm = [inOuter >= 0.25 ? outer : undefined, middle ?? scarf].filter((p): p is Piece => p !== undefined);
    const name = naming(warm);
    if (!chilly && warmth.all <= low + 6) say("warmth", low <= WEATHER.outerwearBelow ? 0.92 : 0.7, warm, `${name.the} ${name.verb("keeps", "keep")} you warm ${atLow(weather)}.`);
    else if (inOuter >= 0.4) say("warmth", 0.6, warm, `${name.the} ${name.verb("adds", "add")} warmth ${atLow(weather)}.`);
  }

  if (wet && outer) {
    const name = naming([outer]);
    if (outer.rainCover === 1) {
      say("wet", 0.97, [outer], snow ? `${name.the} ${name.verb("keeps", "keep")} the snow off.`
        : `${name.the} ${name.verb("keeps", "keep")} the rain off.`);
    } else if (outer.rainCover >= 0.5) {
      say("wet", 0.8, [outer], `${name.the} ${name.verb("gives", "give")} you some cover from the ${snow ? "snow" : "rain"}.`);
    }
  }
  if (snow && footwear?.kind === "boots") {
    const name = naming([footwear]);
    say("wet", 0.85, [footwear], `${name.the} ${name.verb("is", "are")} better in snow than low shoes.`);
  }

  if (!middle && !outerwear && !mid) {
    const airy = [base, bottom].filter((p): p is Piece => p?.kind != null && p.item.warmth !== "heavy")
      .filter((p) => insulationOf(p, p === base ? "base" : "bottom") <= 0.21);
    if (high >= 24 && airy.length > 0 && warmth.stripped >= high - WEATHER.hotLimit) {
      const name = naming(airy);
      say("warmth", 0.9, airy, `${name.the} ${name.verb("is", "are")} light enough ${atHigh(weather)}.`);
    } else if (high >= 16 && high < 26 && base?.kind && bottom?.kind && warmth.all <= low + 5) {
      const name = naming([base, bottom]);
      say("warmth", 0.75, [base, bottom], `${name.the} ${name.verb("is", "are")} enough ${atHigh(weather)} without a jacket.`);
    }
  } else if (low > WEATHER.outerwearBelow && !wet && !keepOuter && warmth.all <= low + 5 && low < 20) {
    const top = outer ?? middle;
    if (top) {
      const name = naming([top]);
      say("warmth", 0.65, [top], `${name.the} ${name.verb("is", "are")} about right ${atLow(weather)}.`);
    }
  }

  if (conditions.windy && low < 18 && outer && outer.rainCover >= 0.3) {
    const name = naming([outer]);
    say("wind", 0.72, [outer], `${name.the} ${name.verb("helps", "help")} against wind of up to ${Math.round(weather.wind_max)} km/h.`);
  }
  return found;
}

const SUITS: Partial<Record<Context["occasion"], string>> = {
  casual: "a casual day", university: "a day at university", travel: "a day of travelling", party: "a party",
};

function occasionReasons(context: Context, placed: readonly Placed[]): Candidate[] {
  const { occasion } = context;
  const rule = OCCASION_RULES[occasion];
  // The clothes seen all day come before the coat.
  const main = placed.filter(({ slot, piece }) => slot !== "accessory" && piece.kind !== null)
    .sort((a, b) => Number(a.slot === "outerwear") - Number(b.slot === "outerwear"));
  let fitting: Piece[];
  let ending: string;
  let strength: number;
  if (occasion === "gym") {
    fitting = main.filter(({ slot, piece }) => slot !== "mid" && slot !== "outerwear" && (rule.allow?.[slot]?.includes(piece.kind!) || piece.sporty))
      .map((p) => p.piece);
    ending = "right for the gym";
    strength = 0.7;
  } else if (SUITS[occasion]) {
    fitting = main.filter(({ piece }) => rule.favour.includes(piece.kind!)).map((p) => p.piece);
    ending = SUITS[occasion];
    strength = 0.45;
  } else {
    fitting = main.filter(({ piece }) => rule.favour.includes(piece.kind!) && piece.item.formality !== "casual"
      && piece.formality !== null && piece.formality >= rule.target - 0.4).map((p) => p.piece);
    ending = `smart enough for ${rule.phrase}`;
    strength = occasion === "date" ? 0.62 : 0.78;
  }
  // Every pair is a candidate, so the one that names something new wins.
  const pairs = fitting.flatMap((a, i) => fitting.slice(i + 1).map((b) => [a, b]));
  const groups = pairs.length > 0 ? pairs : occasion === "casual" ? [] : fitting.map((piece) => [piece]);
  return groups.map((about, i) => {
    const name = naming(about);
    const verb = SUITS[occasion] ? name.verb("suits", "suit") : name.verb("is", "are");
    return { part: "occasion", topic: "occasion", strength: strength - 0.01 * i, about, text: `${name.the} ${verb} ${ending}.` };
  });
}

const MATCHES = [["goes well with", "go well with"], ["is an easy match for", "are an easy match for"], ["works with", "work with"]] as const;

function colourReasons(context: Context, placed: readonly Placed[], { key }: Assessment): Candidate[] {
  const { base, mid, outerwear, bottom, footwear, accessory } = bySlot(placed);
  const found: Candidate[] = [];
  const say = (strength: number, about: Piece[], text: string) => found.push({ part: "colour", topic: "colour", strength, about, text });
  const seen = [mid ?? base, outerwear, bottom, footwear].filter((p): p is Piece => p !== undefined);
  const allKnown = seen.every((p) => p.item.main_colour !== null && p.item.main_colour !== "multicolour");
  const plainly = (p: Piece) => p.item.secondary_colours.every((c) => NEUTRALS.has(c)) && !p.loud;

  if (allKnown && seen.length >= 3) {
    if (placed.every((p) => p.piece.item.main_colour === "black" && p.piece.item.secondary_colours.every((c) => c === "black"))) {
      say(0.6, [], "Everything is black, so it all goes together.");
    }
    const accents = seen.filter(isAccent);
    if (accents.length === 1 && seen.every((p) => p === accents[0] || plainly(p)) && (!mid || !base || !isAccent(base))
      && (!accessory || (accessory.item.main_colour !== null && !isAccent(accessory)))) {
      const name = naming(accents);
      say(0.66, accents, `${name.the} ${name.verb("adds", "add")} the one strong colour.`);
    }
  }

  if (accessory && footwear && accessory.kind === "belt" && accessory.item.main_colour !== null
    && accessory.item.main_colour === footwear.item.main_colour) {
    const name = naming([accessory]);
    say(0.58, [accessory, footwear], `${name.the} matches ${the(footwear)}.`);
  }

  const pairs: [Piece | undefined, Piece | undefined, number][] = [
    [mid ?? base, bottom, 0.56], [outerwear, bottom, 0.5], [outerwear, mid ?? base, 0.5], [mid, base, 0.46], [footwear, bottom, 0.48],
  ];
  for (const [a, b, strength] of pairs) {
    if (!a || !b || !a.item.main_colour || !b.item.main_colour || a.item.main_colour === "multicolour" || b.item.main_colour === "multicolour") continue;
    if (a.item.main_colour === b.item.main_colour) continue;
    const match = context.colour(a, b);
    if (match < 0.86) continue;
    const name = naming([a]);
    const [one, many] = MATCHES[Math.floor(daily(key, a.id) * MATCHES.length)];
    say(strength + (match - 0.86) * 0.5, [a, b], `${name.the} ${name.verb(one, many)} ${the(b)}.`);
  }
  return found;
}

/** Only from recorded wears. A garment without a record may have been worn, so nothing is claimed about it. */
function rotationReasons(context: Context, placed: readonly Placed[]): Candidate[] {
  return placed.flatMap(({ slot, piece }) => {
    const days = context.learned.lastWorn.get(piece.id);
    if (days === undefined || days < REASONS.neglectedDays || slot === "accessory") return [];
    const weeks = Math.floor(days / 7);
    const ago = weeks < 9 ? `${weeks} weeks` : `${Math.floor(days / 30)} months`;
    return [{
      part: "rotation" as const, topic: "rotation", strength: 0.64 + Math.min(0.1, days / 1000), about: [piece],
      text: `You last marked ${the(piece)} as worn ${ago} ago.`,
    }];
  });
}

function preferenceReasons(context: Context, placed: readonly Placed[]): Candidate[] {
  const found: Candidate[] = [];
  const main = placed.filter((p) => p.slot !== "accessory");
  const liked = likedTogether(context.input.feedback, new Set(main.map((p) => p.piece.id)));
  if (liked) {
    const about = main.filter((p) => liked.includes(p.piece.id)).map((p) => p.piece).slice(0, 2);
    const { the: names } = naming(about);
    found.push({ part: "preference", topic: "preference", strength: 0.68, about, text: `You liked ${names.replace("The", "the")} together.` });
  }

  const complaint = context.input.feedback
    .filter((f) => (f.type === "too_formal" || f.type === "too_casual") && f.occasion === context.occasion)
    .sort((a, b) => (a.day < b.day ? 1 : -1))[0];
  if (complaint) {
    const level = (pieces: Piece[]) => {
      const known = pieces.flatMap((p) => (p.home === "accessory" || p.formality === null ? [] : [p.formality]));
      return known.length >= 2 ? known.reduce((a, b) => a + b, 0) / known.length : null;
    };
    const before = level(complaint.item_ids.flatMap((id) => context.pieces.get(id) ?? []));
    const now = level(main.map((p) => p.piece));
    if (before !== null && now !== null) {
      if (complaint.type === "too_formal" && now < before - 0.15) {
        found.push({ part: "preference", topic: "preference", strength: 0.74, about: [], text: "You said an earlier outfit was too formal, so this one is more relaxed." });
      } else if (complaint.type === "too_casual" && now > before + 0.15) {
        found.push({ part: "preference", topic: "preference", strength: 0.74, about: [], text: "You said an earlier outfit was too casual, so this one is smarter." });
      }
    }
  }
  return found;
}

function fitReasons(placed: readonly Placed[]): Candidate[] {
  const { base, mid, bottom } = bySlot(placed);
  const top = mid ?? base;
  if (!top || !bottom) return [];
  const loose = (piece: Piece) => piece.item.fit === "relaxed" || piece.item.fit === "oversized";
  if (!((loose(top) && bottom.item.fit === "slim") || (top.item.fit === "slim" && loose(bottom)))) return [];
  const [wide, slim] = loose(top) ? [top, bottom] : [bottom, top];
  const a = naming([wide]);
  const b = naming([slim]);
  return [{
    part: "style", topic: "style", strength: 0.4, about: [wide, slim],
    text: `${a.the} ${a.verb("is", "are")} loose and ${the(slim)} ${b.verb("is", "are")} slim, so the shapes balance.`,
  }];
}
