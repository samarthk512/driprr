import { expect, it } from "vitest";
import { createCutoutAttempts } from "./cutout-attempts";

function memory(initial?: string) {
  let value = initial ?? null;
  return { getItem: () => value, setItem: (_: string, next: string) => void (value = next) };
}

it("gives up on one garment after three tries, not on others", () => {
  const storage = memory();
  const attempts = createCutoutAttempts(() => storage);
  for (let i = 0; i < 3; i++) {
    expect(attempts.worthTrying("a")).toBe(true);
    attempts.record("a");
  }
  expect(attempts.worthTrying("a")).toBe(false);
  expect(attempts.worthTrying("b")).toBe(true);
});

it("survives damaged or blocked storage", () => {
  expect(createCutoutAttempts(() => memory("{nonsense")).worthTrying("a")).toBe(true);
  const blocked = createCutoutAttempts(() => {
    throw new Error("SecurityError");
  });
  expect(() => blocked.record("a")).not.toThrow();
  expect(blocked.worthTrying("a")).toBe(true);
});
