import { COLOURS, SUBCATEGORIES } from "@/lib/domain/taxonomy";
import type { WordingFacts } from "./facts";

export const MAX_WORDING = 240;

const words = (text: string) => new Set(text.split(/\s+/));

/** Things people wear, including words our own vocabulary does not use. Generic ones are handled in `generic`. */
const GARMENTS = words(`
  ${Object.values(SUBCATEGORIES).flat().filter((name) => name !== "other").join(" ").replaceAll("t-shirt", "tshirt")}
  tee henley overshirt shacket sweater pullover turtleneck rollneck fleece tank blouse tunic jersey knit knits knitwear knitted
  waistcoat tuxedo dress skirt kilt robe gown uniform tracksuit sweatpants leggings tights pants slacks cords cargos
  parka anorak trench overcoat peacoat mac windbreaker cagoule poncho cape cloak shell
  trainer sneaker sneakers boot brogue brogues oxfords derbies moccasins slippers flip-flops sliders slides heels pumps plimsolls
  cap beanie glove sock sunglass glasses shades necktie bow cufflinks braces rucksack backpack tote holdall wallet umbrella
  jewellery ring bracelet necklace chain pyjamas underwear jean chino trouser jogger shoe top tops bottoms footwear accessory
  accessories outerwear layer layers layering layered hood collar sleeves sleeve buttons zip laces
`);

const COLOUR_WORDS = words(`
  ${COLOURS.join(" ")} gray charcoal silver gold golden ivory khaki teal turquoise aqua cyan indigo violet lilac lavender mauve magenta
  maroon crimson scarlet rust coral peach salmon mustard camel sand sandy stone taupe chocolate caramel mint lime emerald
  cobalt denim-blue monochrome monochromatic tonal neutral neutrals dark darker pale bright brighter pastel earthy earth-toned
  colourful color colors colored muted two-tone contrast contrasts contrasting contrasted coloured palette
`);

/** Materials, patterns and cuts. */
const DETAILS = words(`
  cotton wool woollen merino cashmere linen denim leather suede corduroy flannel tweed canvas nylon polyester velvet silk satin
  waterproof water-resistant windproof showerproof breathable insulated padded quilted chunky
  plain striped stripe stripes checked check checks chequered tartan plaid graphic printed print prints floral pattern patterns
  patterned textured texture textures camouflage camo slim skinny tapered oversized baggy loose fitted cropped tailored
  brand branded designer new old vintage favourite favourites favorite lightweight heavyweight thick thin heavy
`);

const HISTORY = words(`
  worn wore wearing-again recent recently lately yesterday week weeks month months ago last again often usually always rarely
  rotation liked loved disliked enjoyed prefer preference preferences feedback rested
`);

/** Two occasions share words with everyday language ("date", "work"), so only clear ones are listed. */
const OCCASION_WORDS = words(`
  university uni lecture lectures campus seminar office desk colleagues meeting meetings client interview presentation date
  dinner romantic party club gym workout training exercise travel travelling traveling journey trip flight airport
  wedding funeral ceremony gala formal casual smart smarter sporty
`);

/** The facts cover the whole time out, so nothing is known about one part of the day. */
const TIME_WORDS = words("morning mornings noon midday lunchtime afternoon evening evenings night tonight overnight dawn dusk commute");
const EVENING = words("evening night tonight");
const isEvening = ({ occasion }: WordingFacts) => occasion === "date" || occasion === "party";

const NUMBER_WORDS = words(`
  two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen
  twenty thirty forty fifty sixty seventy eighty ninety hundred zero minus half
`);

const HYPE = words(`
  perfect perfectly effortless effortlessly elevate elevated elevates stunning amazing ultimate flawless killer fabulous
  sleek chic timeless iconic vibe vibes slay rock rocking turn heads game-changer must-have sophisticated polished
  exude exudes embrace embraces ready-to-go unbeatable gorgeous
`);

const SKY = words(`
  sun sunny sunshine sunlight cloud clouds cloudy overcast grey-skies fog foggy mist misty humid humidity muggy storm storms stormy
  thunder lightning hail sleet ice icy frost frosty puddles gale gales spring summer summery autumn autumnal winter wintry
  seasonal heatwave sky skies
`);

type Test = (weather: NonNullable<WordingFacts["weather"]>) => boolean;
/** When each weather word is true. Anything not listed here or in the reasons is not allowed. */
const WEATHER_TESTS: [Set<string>, Test][] = [
  [words("rain rains rainy raining shower showers showery drizzle drizzly downpour wet wetter damp"), (w) => w.rain_chance_percent >= 30],
  [words("dry"), (w) => w.rain_chance_percent <= 20 && !w.snow],
  [words("snow snowy snowing snowfall"), (w) => w.snow],
  [words("wind winds windy gust gusts gusty blustery breeze breezy"), (w) => w.wind_kmh >= 25],
  [words("hot hotter heat scorching sweltering"), (w) => w.feels_like_high_c >= 25],
  [words("mild milder"), (w) => w.feels_like_high_c >= 11 && w.feels_like_low_c <= 21 && w.feels_like_high_c <= 23],
  [words("cool cooler coolest"), (w) => w.feels_like_low_c <= 16],
  [words("chill chilly chillier crisp fresh"), (w) => w.feels_like_low_c <= 11],
  [words("cold colder coldest"), (w) => w.feels_like_low_c <= 8],
  [words("freezing sub-zero"), (w) => w.feels_like_low_c <= 0],
];
const WEATHER_TALK = words("weather forecast temperature temperatures degree degrees outside outdoors conditions climate");
const DAY_NOUN = "(?:day|days|weather|morning|afternoon|evening|night|spell|conditions|temperatures?|outside|air|forecast|enough outside)";

/** Plurals count too: "scarves" and "greys" are not a way around the lists. "Ties the look together" is not a garment. */
const isIn = (list: Set<string>, word: string) =>
  word !== "ties" && (list.has(word) || list.has(singular(word)) || list.has(word.replace(/ves$/, "f")));

const singular = (word: string) => (word.length > 3 ? word.replace(/(?<!s)s$/, "") : word);

function tokenise(text: string): string[] {
  return text.toLowerCase().normalize("NFKC").replace(/[’‘]/g, "'").replace(/'s\b/g, "")
    .replace(/\b(?:t|tee)[- ]?shirt/g, "tshirt").replace(/\broll[- ]?neck/g, "rollneck")
    .match(/[\p{L}]+(?:-[\p{L}]+)*/gu) ?? [];
}

/** Every word, with hyphenated words also in parts, so "navy-and-white" does not hide a colour. */
const allTokens = (text: string) => tokenise(text).flatMap((word) => (word.includes("-") ? [word, ...word.split("-")] : [word]));

/**
 * Says what is wrong with the AI's wording, or null when it can be shown. It may only use garments, colours, details,
 * numbers and weather that were in the facts. When in doubt it refuses: the engine's own text is always there.
 */
export function findProblem(text: string, facts: WordingFacts): string | null {
  if (text.length < 20 || text.length > MAX_WORDING) return "length";
  if (!/^[\p{Lu}]/u.test(text) || !/[.]$/.test(text)) return "not whole sentences";
  if (/[^\p{L}\p{N}\s.,;:'’‘%°()\-–−&/]/u.test(text) || /https?:|www\.|\.(?:com|co|net|org|uk)\b/i.test(text)) return "characters";
  if (text.replace(/(\d)\.(\d)/g, "$1$2").split(/[.](?:\s+|$)/).filter(Boolean).length > 2) return "sentences";

  const names = facts.garments.map(({ name, type }) => `${name} ${type}`).join(" ");
  const reasons = facts.reasons.join(" ");
  const known = new Set(allTokens(`${names} ${reasons}`).map(singular));
  const inReasons = new Set(allTokens(reasons).map(singular));
  const isKnown = (word: string) => known.has(singular(word));
  const generic = genericWords(facts);

  for (const word of allTokens(text)) {
    if (HYPE.has(word)) return `hype: ${word}`;
    if (isIn(GARMENTS, word) && !isKnown(word) && !generic.has(word) && !generic.has(singular(word))) return `garment: ${word}`;
    if (isIn(COLOUR_WORDS, word) && !isKnown(word)) return `colour: ${word}`;
    if (isIn(DETAILS, word) && !isKnown(word)) return `detail: ${word}`;
    if (HISTORY.has(word) && !inReasons.has(singular(word))) return `history: ${word}`;
    if (OCCASION_WORDS.has(word) && !isKnown(word) && !allTokens(OCCASION_TERMS[facts.occasion]).includes(word)) return `occasion: ${word}`;
    if (TIME_WORDS.has(word) && !inReasons.has(word) && !(EVENING.has(word) && isEvening(facts))) return `time: ${word}`;
    if (NUMBER_WORDS.has(word) && !isKnown(word)) return `number: ${word}`;
  }
  if (SUIT.test(text) && !isKnown("suit")) return "garment: suit";
  return findWrongPairing(text, facts) ?? findWrongNumber(text, facts) ?? findWrongWeather(text, facts, inReasons);
}

/** "A dark suit" is a garment, "chinos suit the office" is not. */
const SUIT = /\b(?:a|an|the|your|this)\s+(?:[\p{L}-]+\s+)?suits?\b(?!\s+(?:a|an|the|your|you|this|that|it|both|and)\b)/iu;

const OCCASION_TERMS: Record<WordingFacts["occasion"], string> = {
  casual: "casual", university: "casual university uni campus lecture lectures", office: "office desk smart smarter",
  meeting: "meeting smart smarter", date: "date", party: "party", gym: "gym workout training exercise",
  travel: "travel travelling journey trip", "formal event": "formal smart smarter",
};

/** Everyday names for what is in the outfit: "shoes" for any footwear, "jacket" for a bomber. */
function genericWords({ garments }: WordingFacts): Set<string> {
  const allowed = new Set<string>();
  for (const { type } of garments) {
    if (/^(?:trainers|boots|loafers|formal shoes|footwear)$/.test(type)) allowed.add("shoes").add("footwear");
    if (/^(?:bomber|denim jacket|leather jacket|jacket|blazer|puffer|raincoat|outerwear)$/.test(type)) allowed.add("jacket");
    if (/^(?:coat|raincoat)$/.test(type)) allowed.add("coat");
    if (/^(?:hoodie|sweatshirt|jumper|cardigan|gilet|jacket|bomber|denim jacket|leather jacket|blazer|coat|puffer|raincoat|outerwear)$/.test(type)) {
      for (const word of ["layer", "layers", "layering", "layered"]) allowed.add(word);
    }
    if (/^(?:t-shirt|polo|shirt|hoodie|sweatshirt|jumper|cardigan|vest|top)$/.test(type)) allowed.add("top");
  }
  return allowed;
}

/** "White jeans" is wrong when it is the T-shirt that is white, although both words are in the facts. */
function findWrongPairing(text: string, { garments }: WordingFacts): string | null {
  const items = garments.map(({ name, type }) => new Set(allTokens(`${name} ${type}`).map(singular)));
  for (const clause of text.split(/[.,;:()]|\b(?:and|with|under|over|against|to|for|while|as|the|your|a)\b/i)) {
    const tokens = allTokens(clause);
    const nounAt = tokens.findLastIndex((word) => isIn(GARMENTS, word) && items.some((item) => item.has(singular(word))));
    if (nounAt < 1) continue;
    const described = tokens.slice(0, nounAt + 1).filter((word) => isIn(GARMENTS, word) || isIn(COLOUR_WORDS, word) || isIn(DETAILS, word));
    const colourful = described.some((word) => !isIn(GARMENTS, word));
    if (colourful && !items.some((item) => described.every((word) => item.has(singular(word))))) return `pairing: ${described.join(" ")}`;
  }
  return null;
}

function findWrongNumber(text: string, { weather, garments, reasons }: WordingFacts): string | null {
  const given = `${garments.map(({ name }) => name).join(" ; ")} ; ${reasons.join(" ; ")}`;
  const numbers = readNumbers(text);
  const inFacts = readNumbers(given);
  const degrees = weather ? [weather.feels_like_low_c, weather.feels_like_high_c] : [];
  for (const { value, unit } of numbers) {
    const fromReasons = inFacts.some((fact) => fact.value === value && (fact.unit === unit || unit === "none"));
    const fromWeather = weather !== null && (
      (unit === "percent" && value === weather.rain_chance_percent)
      || (unit === "speed" && value === weather.wind_kmh)
      || (unit === "degrees" && degrees.includes(value)));
    if (!fromReasons && !fromWeather) return `number: ${value} ${unit}`;
  }
  return null;
}

type Unit = "percent" | "speed" | "rain" | "degrees" | "none";

function readNumbers(text: string): { value: number; unit: Unit }[] {
  const found = [...text.matchAll(/(?<![\d\p{L}])([-−–]?)(\d+(?:\.\d+)?)\s*(%|per ?cent|percent|km\/?h|kph|mph|mm|°(?:\s?[CF]\b)?|degrees|C\b)?/giu)];
  const numbers = found.map((match) => {
    const unit = (match[3] ?? "").toLowerCase();
    const kind: Unit = /^(?:%|per)/.test(unit) ? "percent" : /^(?:km|kph)/.test(unit) ? "speed" : unit === "mm" ? "rain"
      : /^(?:°(?!\s?f)|degrees|c$)/.test(unit) ? "degrees" : "none";
    // Units we never use ("mph", Fahrenheit) make the number wrong whatever its value.
    const value = unit === "mph" || /^°\s?f/.test(unit) ? Number.NaN : Number(match[2]) * (match[1] ? -1 : 1);
    return { value, unit: kind, start: match.index, end: match.index + match[0].length };
  });
  // In "12 to 17 degrees" the first number has the unit of the second.
  for (let index = numbers.length - 2; index >= 0; index--) {
    const between = text.slice(numbers[index].end, numbers[index + 1].start);
    if (numbers[index].unit === "none" && /^\s*(?:to|and|or|-|–|down to|up to)?\s*$/i.test(between)) numbers[index].unit = numbers[index + 1].unit;
  }
  return numbers;
}

function findWrongWeather(text: string, { weather }: WordingFacts, inReasons: Set<string>): string | null {
  const lower = text.toLowerCase();
  const tokens = allTokens(text);
  for (const word of tokens) {
    const stated = inReasons.has(singular(word));
    if (SKY.has(word) && !stated) return `weather: ${word}`;
    if (WEATHER_TALK.has(word) && !stated && !weather) return `weather: ${word}`;
    for (const [group, isTrue] of WEATHER_TESTS) {
      if (!group.has(word) || stated) continue;
      if (!weather || !isTrue(weather)) return `weather: ${word}`;
    }
  }

  // "Warm" is about the clothes in "keeps you warm", but about the weather in "a warm day".
  const warmDay = new RegExp(`\\bwarm(?:er|est)?\\s+${DAY_NOUN}|\\b(?:stay|stays|be|gets?|feels?|turns?|warms?)\\s+(?:up|warm(?:er)?)\\b.*\\b(?:later|outside|today)`);
  if (warmDay.test(lower) && !/\bwarm/.test([...inReasons].join(" ")) && !(weather && weather.feels_like_high_c >= 18)) return "weather: warm";

  // A true word can still be used the wrong way round.
  const deniesRain = /\b(?:no|without|free of|rain-free)\s*(?:any\s+)?(?:rain|showers)?|\bstay(?:s|ing)?\s+dry\b/;
  const says = lower.match(deniesRain)?.[0] ?? "";
  if (weather && weather.rain_chance_percent > 20 && /rain|showers/.test(says)) return "weather: denies rain";
  return null;
}
