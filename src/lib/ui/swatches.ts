import type { COLOURS } from "@/lib/domain/taxonomy";

/** Swatches for the colour vocabulary, tuned to look like dyed cloth rather than CSS colour names. */
export const SWATCHES: Record<(typeof COLOURS)[number], string> = {
  black: "#17181a",
  white: "#fbfbf9",
  grey: "#8d9194",
  navy: "#1d2a47",
  blue: "#2f5fae",
  "light blue": "#a9c6e3",
  beige: "#d8c7a9",
  cream: "#f1e9d5",
  brown: "#5e4030",
  tan: "#b98a57",
  olive: "#6a6b3c",
  green: "#2f6b48",
  red: "#b3282d",
  burgundy: "#641f31",
  pink: "#e3a7b4",
  purple: "#64468a",
  orange: "#d9732b",
  yellow: "#e5bd3c",
  multicolour: "conic-gradient(#b3282d, #e5bd3c, #2f6b48, #2f5fae, #64468a, #b3282d)",
};
