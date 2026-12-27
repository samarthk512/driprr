import type { Garment } from "@/lib/domain/garment";

/** A tagged and confirmed garment. For tests only. */
export function testGarment(change: Partial<Garment> = {}): Garment {
  return {
    id: "g1",
    client_upload_id: "c1",
    name: "Navy Oxford shirt",
    brand: null,
    product: null,
    colourway: null,
    category: "top",
    subcategory: "shirt",
    main_colour: "navy",
    secondary_colours: [],
    pattern: "plain",
    material: null,
    fit: "regular",
    style_tags: ["classic"],
    seasons: ["spring", "autumn"],
    warmth: "light",
    formality: "smart casual",
    availability: "available",
    notes: null,
    processing_status: "ready",
    processing_error: null,
    original_url: "https://files.test/g1/original.jpg?token=a",
    cutout_url: null,
    front_url: null,
    back_url: null,
    ai_result: null,
    user_confirmed_fields: [],
    created_at: "2026-01-01T10:00:00Z",
    updated_at: "2026-01-01T10:00:00Z",
    ...change,
  };
}
