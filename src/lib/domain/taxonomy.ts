/**
 * Single source of truth for wardrobe vocabulary.
 * The database check constraints, the AI schema and the UI all follow these lists.
 */
export const CATEGORIES = ["top", "bottom", "outerwear", "footwear", "accessory"] as const;

export const SUBCATEGORIES = {
  top: ["t-shirt", "polo", "shirt", "hoodie", "sweatshirt", "jumper", "cardigan", "vest", "other"],
  bottom: ["jeans", "chinos", "trousers", "joggers", "shorts", "other"],
  outerwear: ["jacket", "bomber", "denim jacket", "leather jacket", "blazer", "coat", "puffer", "gilet", "raincoat", "other"],
  footwear: ["trainers", "boots", "loafers", "formal shoes", "sandals", "other"],
  accessory: ["belt", "hat", "scarf", "gloves", "bag", "watch", "tie", "sunglasses", "socks", "other"],
} as const satisfies Record<(typeof CATEGORIES)[number], readonly string[]>;

export const COLOURS = [
  "black", "white", "grey", "navy", "blue", "light blue", "beige", "cream", "brown", "tan",
  "olive", "green", "red", "burgundy", "pink", "purple", "orange", "yellow", "multicolour",
] as const;

export const PATTERNS = ["plain", "striped", "checked", "graphic", "printed", "textured", "camouflage", "other"] as const;
export const FITS = ["slim", "regular", "relaxed", "oversized"] as const;
export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export const WARMTHS = ["light", "medium", "heavy"] as const;
export const FORMALITIES = ["casual", "smart casual", "formal"] as const;
export const STYLE_TAGS = ["minimal", "streetwear", "smart casual", "sporty", "workwear", "classic", "outdoor", "vintage"] as const;

export const AVAILABILITIES = ["available", "laundry", "archived"] as const;

/** uploaded -> processing -> needs_review -> ready, or processing -> failed (retryable). */
export const PROCESSING_STATUSES = ["uploaded", "processing", "needs_review", "ready", "failed"] as const;

export type Category = (typeof CATEGORIES)[number];
export type Availability = (typeof AVAILABILITIES)[number];
export type ProcessingStatus = (typeof PROCESSING_STATUSES)[number];
