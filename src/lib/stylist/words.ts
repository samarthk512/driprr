import type { Slot } from "@/lib/domain/outfit";
import { COLOURS, FITS, PATTERNS, SUBCATEGORIES } from "@/lib/domain/taxonomy";
import { REASONS } from "./config";
import type { Piece } from "./piece";

/**
 * Words that carry no capital inside a sentence. Anything else keeps the capital its owner gave it, so
 * "Barbour jacket" stays, while "Navy jumper" becomes "navy jumper".
 */
const COMMON = new Set([
  ...[...COLOURS, ...PATTERNS, ...FITS, ...Object.values(SUBCATEGORIES).flat()].flatMap((word) => word.split(" ")),
  ..."dark light pale bright mid deep off washed faded distressed ripped raw stone charcoal khaki rust teal mustard gold silver camel ivory maroon indigo turquoise lilac sage taupe ecru".split(" "),
  ..."cotton wool woollen woolly merino cashmere linen denim leather suede corduroy cord flannel fleece jersey tweed canvas nylon velvet silk satin knit knitted chunky ribbed cable waffle quilted padded puffer waxed towelling".split(" "),
  ..."striped stripe stripy check checked chequered floral graphic logo print printed plain patterned spotted embroidered".split(" "),
  ..."long short cropped sleeved long-sleeved short-sleeved sleeveless hooded zip zip-up zipped button-down button-up buttoned collared crew crew-neck v-neck neck roll roll-neck high-top low-top chunky slim skinny straight tapered wide wide-leg loose baggy boxy heavy lightweight warm thick thin thermal waterproof".split(" "),
  ..."shirt shirts tee tees t-shirt top tops vest polo henley overshirt hoodie sweatshirt sweater jumper pullover cardigan gilet waistcoat jean chino trouser pants suit cargo track running gym training sports sport sporty swim swimming tailored smart casual formal dress evening jogger short bermuda".split(" "),
  ..."jacket coat overcoat raincoat trench parka anorak bomber blazer mac trucker biker varsity puffer shell shoe shoes trainer trainers sneakers boot boots ankle hiking walking desert loafer loafers brogues lace-up lace-ups slip-on slip-ons sandals sliders slides flip-flops slippers".split(" "),
  ..."cap beanie hat scarf glove gloves tie bag backpack rucksack tote holdall belt watch sock socks glasses sunglasses bow winter summer spring autumn rain work wedding favourite old new vintage retro plain pair basic everyday soft big small two-tone colour-block minimal classic and with of in for the a".split(" "),
]);

const PLURAL_KINDS = new Set<string>([
  "jeans", "chinos", "trousers", "joggers", "shorts", "trainers", "boots", "loafers", "formal shoes", "sandals", "gloves",
  "sunglasses", "socks",
]);

const TYPELESS: Record<Slot, string> = {
  base: "top", mid: "top", outerwear: "jacket", bottom: "bottoms", footwear: "shoes", accessory: "accessory",
};

function inSentence(name: string): string {
  return name
    .replace(/[\s.!?,;:]+$/u, "").replace(/!/g, "").replace(/^(the|my|a|an)\s+/i, "").replace(/\s+/g, " ").trim()
    .split(" ")
    .map((word) => (COMMON.has(word.toLowerCase()) || /^t-shirts?$/i.test(word) ? word.toLowerCase() : word))
    .join(" ");
}

export interface Mention { text: string; plural: boolean }

/** How a sentence refers to a garment, without "the": "navy jumper", "beige chinos". */
export function mention(piece: Piece): Mention {
  const { name, product, main_colour } = piece.item;
  // A product name is a proper noun: "Nike Dunk Low" stays as it is.
  const called = name ? (product ? name.trim() : inSentence(name)) : "";
  const useName = called.length > 0 && called.length <= REASONS.longName;
  const type = piece.kind ?? TYPELESS[piece.home];
  const colour = main_colour && main_colour !== "multicolour" ? `${main_colour} ` : "";
  const text = useName ? called : `${colour}${type}`;
  // "The Air Jordan 1 High goes with": one model, although it is a pair.
  if (useName && product) return { text, plural: false };
  return { text, plural: isPlural(text, useName ? piece.kind : type) };
}

function isPlural(text: string, kind: string | null): boolean {
  if (/^pair of /i.test(text)) return false;
  const last = text.toLowerCase().split(" ").at(-1) ?? "";
  if (kind !== null && PLURAL_KINDS.has(kind)) {
    // "White leather trainer": the owner wrote it in the singular.
    return kind.split(" ").at(-1)!.slice(0, -1) !== last;
  }
  if (kind === "bottoms" || kind === "shoes") return true;
  if (kind !== null) return false;
  return /[^s'’u]s$/.test(last);
}

export function list(words: readonly string[], last = "and"): string {
  if (words.length < 2) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} ${last} ${words.at(-1)}`;
}

/** "navy jumper and beige chinos", with the verb to go with it. Two garments with the same name are not worth naming. */
export function naming(pieces: readonly Piece[]): { the: string; plural: boolean; verb: (one: string, many: string) => string } {
  const mentions = pieces.map(mention);
  const plural = mentions.length > 1 || (mentions[0]?.plural ?? false);
  return { the: `The ${list(mentions.map((m) => m.text))}`, plural, verb: (one, many) => (plural ? many : one) };
}

export const distinctNames = (pieces: readonly Piece[]): boolean =>
  new Set(pieces.map((piece) => mention(piece).text.toLowerCase())).size === pieces.length;
