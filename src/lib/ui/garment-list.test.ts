import { describe, expect, it } from "vitest";
import { TAGGING_VERSION, type AiResult } from "@/lib/domain/garment";
import { deservesSecondLook, isWaitingForTags, keepUrl, replaceAll, toReview, upsert } from "./garment-list";
import { testGarment } from "./test-garment";

const NOW = Date.parse("2026-01-01T12:00:00Z");
const signed = (path: string, minutesLeft: number, mark = "") =>
  `https://files.test/${path}?token=h.${btoa(JSON.stringify({ exp: NOW / 1000 + minutesLeft * 60, mark }))}.s`;

describe("keepUrl", () => {
  it("keeps a URL that is still good for the same file", () => {
    expect(keepUrl(signed("a", 30), signed("a", 60), NOW)).toBe(signed("a", 30));
  });
  it("moves on when it is about to expire, is for another file, or is not signed", () => {
    expect(keepUrl(signed("a", 4), signed("a", 60), NOW)).toBe(signed("a", 60));
    expect(keepUrl(signed("a", 30), signed("b", 60), NOW)).toBe(signed("b", 60));
    expect(keepUrl("https://files.test/a", signed("a", 60), NOW)).toBe(signed("a", 60));
    expect(keepUrl(null, signed("a", 60), NOW)).toBe(signed("a", 60));
    expect(keepUrl(signed("a", 30), null, NOW)).toBeNull();
  });
});

describe("upsert", () => {
  const old = testGarment({ updated_at: "2026-01-01T10:00:00Z", original_url: signed("a", 30) });
  it("adds, replaces in place and ignores an answer that arrives late", () => {
    const other = testGarment({ id: "g2" });
    expect(upsert([old], other, NOW).map(({ id }) => id)).toEqual(["g2", "g1"]);
    const newer = testGarment({ name: "New", updated_at: "2026-01-01T11:00:00Z", original_url: signed("a", 60) });
    const list = upsert([other, old], newer, NOW);
    expect(list[1]).toMatchObject({ name: "New", original_url: signed("a", 30) });
    expect(upsert(list, old, NOW)).toBe(list);
  });
  it("drops deleted items on a full reload", () => {
    expect(replaceAll([old, testGarment({ id: "gone" })], [old], NOW)).toHaveLength(1);
  });
});

it("picks up photos that never finished tagging", () => {
  const waiting = (["uploaded", "processing", "needs_review", "ready", "failed"] as const).filter((processing_status) =>
    isWaitingForTags(testGarment({ processing_status })),
  );
  expect(waiting).toEqual(["uploaded", "processing"]);
});

it("reviews the oldest first", () => {
  const item = (id: string, day: number) =>
    testGarment({ id, processing_status: "needs_review", created_at: `2026-01-0${day}T00:00:00Z` });
  expect(toReview([item("b", 2), testGarment(), item("a", 1)]).map(({ id }) => id)).toEqual(["a", "b"]);
});

describe("deservesSecondLook", () => {
  const tagged = (version?: number) => ({ version }) as AiResult;
  it("picks finished garments tagged by an older version, and no others", () => {
    expect(deservesSecondLook(testGarment({ ai_result: tagged() }))).toBe(true);
    expect(deservesSecondLook(testGarment({ ai_result: tagged(TAGGING_VERSION - 1), processing_status: "needs_review" }))).toBe(true);
    expect(deservesSecondLook(testGarment({ ai_result: tagged(TAGGING_VERSION) }))).toBe(false);
    expect(deservesSecondLook(testGarment({ ai_result: null }))).toBe(false);
    expect(deservesSecondLook(testGarment({ ai_result: tagged(), processing_status: "failed" }))).toBe(false);
  });
});
