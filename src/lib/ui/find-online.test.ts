import { describe, expect, it } from "vitest";
import { lensUrl, picturesUrl } from "./find-online";
import { testGarment } from "./test-garment";

const query = (url: string | null) => new URL(url!).searchParams.get("q");

describe("finding an item online", () => {
  it("hands Lens the whole signed address", () => {
    const original_url = "https://x.supabase.co/original.jpg?token=a.b&c=1";
    expect(new URL(lensUrl({ original_url })!).searchParams.get("url")).toBe(original_url);
    expect(lensUrl({ original_url: null })).toBeNull();
    expect(lensUrl({ original_url: "http://127.0.0.1/original.jpg" })).toBeNull();
  });

  it("searches for the exact product, without saying the brand twice", () => {
    expect(query(picturesUrl(testGarment({ brand: "Nike", product: "Nike Dunk Low", colourway: "Panda", category: "footwear" }))))
      .toBe("Nike Dunk Low Panda side");
    expect(query(picturesUrl(testGarment({ brand: "Acne Studios", product: "Mohair scarf" })))).toBe("Acne Studios Mohair scarf front back");
    expect(query(picturesUrl(testGarment()))).toBe("Navy Oxford shirt front back");
    expect(picturesUrl(testGarment({ name: null }))).toBeNull();
  });
});
