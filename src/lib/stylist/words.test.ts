import { describe, expect, it } from "vitest";
import type { StylistItem } from "@/lib/domain/outfit";
import { toPiece } from "./piece";
import { garment } from "./test-wardrobes";
import { list, mention, naming } from "./words";

const piece = (name: string | null, kind: string | null, colour: StylistItem["main_colour"] = "navy", category?: StylistItem["category"]) => {
  const item = garment("x", name, kind, colour);
  return toPiece({ ...item, category: category ?? item.category }, 0)!;
};

describe("mention", () => {
  it("treats a product name as a proper noun", () => {
    const shoes = garment("x", "Nike Air Max Plus Black", "trainers", "black", { product: "Air Max Plus Black" });
    expect(mention(toPiece(shoes, 0)!)).toEqual({ text: "Nike Air Max Plus Black", plural: false });
  });

  it.each([
    ["Navy checked shirt", "shirt", "navy checked shirt", false],
    ["White T-shirt", "t-shirt", "white t-shirt", false],
    ["Light blue Oxford shirt", "shirt", "light blue Oxford shirt", false],
    ["Barbour jacket", "jacket", "Barbour jacket", false],
    ["Black Zip Hoodie", "hoodie", "black zip hoodie", false],
    ["My favourite jeans", "jeans", "favourite jeans", true],
    ["The best shirt ever!!", "shirt", "best shirt ever", false],
    ["Levi's 501", "jeans", "Levi's 501", true],
    ["White leather trainers", "trainers", "white leather trainers", true],
    ["White leather trainer", "trainers", "white leather trainer", false],
    ["Pair of brown boots", "boots", "pair of brown boots", false],
    ["Grey shirt with stripes", "shirt", "grey shirt with stripes", false],
    ["Black dress shoes", "formal shoes", "black dress shoes", true],
  ])("%s", (name, kind, text, plural) => expect(mention(piece(name, kind))).toEqual({ text, plural }));

  it("describes a garment without a name by what is known", () => {
    expect(mention(piece(null, "jumper"))).toEqual({ text: "navy jumper", plural: false });
    expect(mention(piece(null, "chinos", null))).toEqual({ text: "chinos", plural: true });
    expect(mention(piece(null, "jumper", "multicolour"))).toEqual({ text: "jumper", plural: false });
    expect(mention(piece(null, null, "grey", "bottom"))).toEqual({ text: "grey bottoms", plural: true });
    expect(mention(piece(null, "other", "grey", "footwear"))).toEqual({ text: "grey shoes", plural: true });
    expect(mention(piece("Black slippers", "other", "black", "footwear"))).toEqual({ text: "black slippers", plural: true });
  });

  it("does not repeat a very long name", () => {
    expect(mention(piece("Navy jumper that my grandmother knitted for me in the winter of 2019", "jumper")).text).toBe("navy jumper");
  });
});

it("joins names and picks the verb", () => {
  expect(list(["a"])).toBe("a");
  expect(list(["a", "b", "c"], "or")).toBe("a, b or c");
  const one = naming([piece("Navy jumper", "jumper")]);
  expect(`${one.the} ${one.verb("keeps", "keep")}`).toBe("The navy jumper keeps");
  const shoes = naming([piece("Brown boots", "boots")]);
  expect(`${shoes.the} ${shoes.verb("keeps", "keep")}`).toBe("The brown boots keep");
  const two = naming([piece("Navy jumper", "jumper"), piece("Grey scarf", "scarf")]);
  expect(`${two.the} ${two.verb("keeps", "keep")}`).toBe("The navy jumper and grey scarf keep");
});
