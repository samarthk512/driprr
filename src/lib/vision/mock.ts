import { TAGGING_VERSION, type AiResult } from "@/lib/domain/garment";
import type { VisionProvider } from "./types";

/** Fixed answer for tests and offline development. The model name shows it is not a real result. */
export class MockVisionProvider implements VisionProvider {
  async tagGarment(): Promise<AiResult> {
    return {
      is_garment: true,
      multiple_garments: false,
      attributes: {
        name: "Navy checked shirt",
        brand: null,
        product: null,
        colourway: null,
        category: "top",
        subcategory: "shirt",
        main_colour: "navy",
        secondary_colours: ["white"],
        pattern: "checked",
        material: null,
        fit: "regular",
        style_tags: ["smart casual"],
        seasons: ["spring", "autumn"],
        warmth: "light",
        formality: "smart casual",
      },
      confidence: {
        name: 0.9, category: 0.98, subcategory: 0.95, main_colour: 0.9, secondary_colours: 0.8, pattern: 0.95,
        fit: 0.4, style_tags: 0.7, seasons: 0.65, warmth: 0.7, formality: 0.75,
      },
      model: "mock",
      version: TAGGING_VERSION,
      tagged_at: new Date().toISOString(),
    };
  }
}
