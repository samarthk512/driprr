import type { Compromise, Slot } from "@/lib/domain/outfit";
import { OCCASION_RULES, WEATHER } from "./config";
import type { Placed } from "./colour";
import { atHigh, atLow, onceWarm } from "./conditions";
import { fitsSlot, type Piece } from "./piece";
import { occasionFault, type Broken } from "./rules";
import type { Context } from "./score";
import { list, naming } from "./words";

const RULE_ORDER: Compromise["rule"][] = ["occasion", "warmth", "heat", "rain"];

const is = (piece: Piece) => {
  const name = naming([piece]);
  return `${name.the} ${name.verb("is", "are")}`;
};

/** One honest sentence per broken rule. "You have no" is only said when it is true of the whole wardrobe. */
export function describeBroken(context: Context, placed: readonly Placed[], broken: readonly Broken[]): Compromise[] {
  const { occasion, conditions, weather, usable } = context;
  const { phrase, wants } = OCCASION_RULES[occasion];
  const passing = (slot: Slot) => usable.filter((piece) => {
    if (!fitsSlot(piece, slot)) return false;
    const fault = occasionFault(piece, slot, occasion, conditions);
    return !fault || fault.rule === "casualItem" || fault.rule === "casualOuter";
  });
  const found: Compromise[] = [];
  const say = (rule: Compromise["rule"], text: string) => found.push({ rule, text });
  const breaks = (rule: Broken["rule"]) => broken.some((b) => b.rule === rule);

  const lacking: string[] = [];
  for (const fault of broken) {
    switch (fault.rule) {
      case "unsuitable": {
        const want = wants[fault.slot];
        if (want && passing(fault.slot).length === 0) lacking.push(want);
        else say("occasion", `${is(fault.piece)} ${occasion === "gym" || fault.piece.special ? "not right" : "too casual"} for ${phrase}.`);
        break;
      }
      case "casualItem":
        say("occasion", `${is(fault.piece)} on the casual side for ${phrase}.`);
        break;
      case "casualOuter":
        if (!breaks("blazerUnderCoat")) say("occasion", `${is(fault.piece)} on the casual side for ${phrase}.`);
        break;
      case "blazerUnderCoat": {
        const bottom = placed.find((p) => p.slot === "bottom")?.piece;
        const fit = (blazer: Piece) => (bottom ? context.style(blazer, bottom) + context.colour(blazer, bottom) : 0);
        const [blazer] = usable.filter((piece) => piece.kind === "blazer").sort((a, b) => fit(b) - fit(a));
        if (blazer) say("occasion", `${is(fault.piece)} there for the weather, so bring ${naming([blazer]).the.replace("The", "the")} for indoors.`);
        break;
      }
      case "blazerMissing":
        say("occasion", `This has no blazer, which ${phrase} usually calls for.`);
        break;
    }
  }
  if (lacking.length > 0) {
    found.unshift({ rule: "occasion", text: `You have no ${list(lacking, "or")} available for ${phrase}, so this is the closest match.` });
  }

  if (weather) {
    for (const fault of broken) {
      switch (fault.rule) {
        case "noOuterwear": {
          const owned = usable.some((piece) => piece.home === "outerwear");
          say("warmth", passing("outerwear").length > 0 ? `This has no outer layer, so it may feel cold ${atLow(weather)}.`
            : `You have no jacket or coat available${owned ? ` for ${phrase}` : ""}, so this may feel cold ${atLow(weather)}.`);
          break;
        }
        case "tooCold":
          if (!breaks("noOuterwear")) say("warmth", `This may feel cold ${atLow(weather)}, so add a layer if you can.`);
          break;
        case "bareInCold": {
          const name = naming([fault.piece]);
          say("warmth", `${name.the} may feel cold ${atLow(weather)}.`);
          break;
        }
        case "needlessLayer": {
          const name = naming([fault.piece]);
          say("heat", `You will hardly need ${name.the.replace("The", "the")}, even ${atLow(weather)}.`);
          break;
        }
        case "tooHot":
          if (!breaks("needlessLayer")) say("heat", `${naming([fault.piece]).the} may feel warm ${atHigh(weather)}.`);
          break;
        case "heavyOnMildDay":
          say("heat", `${naming([fault.piece]).the} may feel heavy ${onceWarm(weather)}.`);
          break;
        case "noRainCover": {
          const covered = passing("outerwear").some((piece) => piece.rainCover >= WEATHER.rainCover);
          const what = weather.snow ? "snow" : "rain";
          say("rain", covered ? `Nothing here keeps the ${what} off, so take an umbrella.`
            : `You have nothing available that keeps the ${what} off, so take an umbrella.`);
          break;
        }
        case "badInRain":
          say("rain", `${is(fault.piece)} a poor choice in the ${weather.snow ? "snow" : "rain"}.`);
          break;
        case "notForSnow": {
          const boots = usable.some((piece) => piece.kind === "boots");
          say("rain", boots ? `${is(fault.piece)} not made for snow.` : "You have no boots available for the snow.");
          break;
        }
      }
    }
  }
  return found.sort((a, b) => RULE_ORDER.indexOf(a.rule) - RULE_ORDER.indexOf(b.rule));
}
