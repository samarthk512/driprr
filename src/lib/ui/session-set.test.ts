import { afterEach, describe, expect, it, vi } from "vitest";
import { createSessionSet } from "./session-set";

afterEach(() => vi.unstubAllGlobals());

function storage(initial: Record<string, string> = {}) {
  const kept = new Map(Object.entries(initial));
  vi.stubGlobal("sessionStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value) });
}

describe("createSessionSet", () => {
  it("is still known after a reload", () => {
    storage();
    createSessionSet("k").add("a");
    const reloaded = createSessionSet("k");
    expect([reloaded.has("a"), reloaded.has("b")]).toEqual([true, false]);
  });
  it("copes with broken or missing storage", () => {
    storage({ k: "{oops" });
    expect(createSessionSet("k").has("a")).toBe(false);
    vi.stubGlobal("sessionStorage", undefined);
    const set = createSessionSet("k");
    set.add("a");
    expect(set.has("a")).toBe(true);
  });
});
