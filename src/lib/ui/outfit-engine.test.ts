import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Outfit, TodayPlan } from "@/lib/domain/outfit";
import { Failure } from "./failures";
import { createOutfitEngine, listed, planOf, type OutfitEngineDeps, type Undo } from "./outfit-engine";
import { testOutfit, testPlan } from "./test-outfit";

const DAY = "2026-03-02";

/** A promise to be settled by the test. */
function held<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => ((resolve = yes), (reject = no)));
  return { promise, resolve, reject };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

let now: Date;
let server: Map<string, Outfit>;
let said: { text: string; undo?: Undo }[];
let api: { [K in keyof OutfitEngineDeps["api"]]: ReturnType<typeof vi.fn<OutfitEngineDeps["api"][K]>> };
let onSignedOut: ReturnType<typeof vi.fn<() => void>>;

const update = (id: string, change: Partial<Outfit>) => {
  const next = { ...server.get(id)!, ...change };
  server.set(id, next);
  return next;
};
const plan = (...ids: string[]): TodayPlan => testPlan(ids.map((id) => server.get(id)!));

beforeEach(() => {
  now = new Date(2026, 2, 2, 8, 30);
  server = new Map(["a", "b", "c", "d"].map((id) => [id, testOutfit(id)]));
  said = [];
  onSignedOut = vi.fn();
  api = {
    getToday: vi.fn(async (query) => (query.another ? plan("d") : plan("a", "b", "c"))),
    swapPiece: vi.fn(async () => plan("a", "d", "c")),
    listOutfits: vi.fn(async (view) => [...server.values()].filter((outfit) => (view === "saved" ? outfit.saved : outfit.worn_days.length))),
    saveOutfit: vi.fn(async (id, name) => update(id, { saved: true, ...(name === undefined ? null : { name }) })),
    unsaveOutfit: vi.fn(async (id) => update(id, { saved: false })),
    wearOutfit: vi.fn(async (id, day) => update(id, { worn_days: [...server.get(id)!.worn_days, day] })),
    unwearOutfit: vi.fn(async (id, day) => update(id, { worn_days: server.get(id)!.worn_days.filter((worn) => worn !== day) })),
    explainOutfit: vi.fn(async (id) => update(id, { explanation: "Better words.", explanation_ai: true })),
    sendFeedback: vi.fn(async () => "f1"),
    takeBackFeedback: vi.fn(async () => {}),
  };
});

const create = () =>
  createOutfitEngine({
    api,
    now: () => now,
    knownGarment: () => undefined,
    say: (text, undo) => said.push({ text, undo }),
    explained: new Set(),
    onSignedOut,
  });
async function opened() {
  const engine = create();
  engine.openToday();
  await settle();
  return engine;
}
const outfit = (engine: ReturnType<typeof create>, id: string) => engine.getState().byId[id]!;

describe("opening the day", () => {
  it("asks for the local day and hour, once", async () => {
    const engine = create();
    engine.openToday();
    engine.openToday();
    await settle();
    expect(api.getToday).toHaveBeenCalledExactlyOnceWith({ day: DAY, hour: 8 });
    expect(planOf(engine.getState())?.outfits.map(({ id }) => id)).toEqual(["a", "b", "c"]);
    expect(engine.getState().today.shownId).toBe("a");
  });
  it("opens on the outfit already worn today", async () => {
    update("b", { worn_days: [DAY] });
    expect((await opened()).getState().today).toMatchObject({ shownId: "b", changing: false });
  });
  it("moves to an outfit that was marked as worn elsewhere", async () => {
    const engine = await opened();
    update("c", { worn_days: [DAY] });
    now = new Date(2026, 2, 2, 12);
    engine.openToday();
    await settle();
    expect(engine.getState().today.shownId).toBe("c");
  });
  it("refreshes quietly on the same day and keeps the outfit on show", async () => {
    const engine = await opened();
    engine.show("c");
    now = new Date(2026, 2, 2, 12);
    engine.openToday();
    expect(engine.getState().today.status).toBe("ready");
    await settle();
    expect(engine.getState().today.shownId).toBe("c");
    api.getToday.mockRejectedValueOnce(new Failure("network"));
    now = new Date(2026, 2, 2, 13);
    engine.openToday();
    await settle();
    expect(engine.getState()).toMatchObject({ problem: null, today: { status: "ready" } });
  });
  it("starts afresh on a new day", async () => {
    const engine = await opened();
    engine.show("c");
    now = new Date(2026, 2, 3, 7);
    api.getToday.mockResolvedValueOnce({ ...plan("d"), day: "2026-03-03" });
    engine.openToday();
    expect(engine.getState().today).toMatchObject({ status: "loading", plan: null });
    await settle();
    expect(engine.getState().today.shownId).toBe("d");
  });
  it("shows a first failure and tries again", async () => {
    api.getToday.mockRejectedValueOnce(new Failure("network"));
    const engine = await opened();
    expect(engine.getState().today.status).toBe("error");
    engine.openToday();
    await settle();
    expect(engine.getState().today.status).toBe("ready");
  });
  it("reports a lost session", async () => {
    api.getToday.mockRejectedValueOnce(new Failure("unauthenticated"));
    await opened();
    expect(onSignedOut).toHaveBeenCalled();
  });
  it("does not let a slow refresh undo a change made meanwhile", async () => {
    const engine = await opened();
    const slow = held<TodayPlan>();
    const stale = plan("a", "b", "c");
    api.getToday.mockReturnValueOnce(slow.promise);
    now = new Date(2026, 2, 2, 12);
    engine.openToday();
    await engine.setSaved(outfit(engine, "a"), true);
    slow.resolve(stale);
    await settle();
    expect(outfit(engine, "a").saved).toBe(true);
  });
});

describe("saving, wearing and undoing", () => {
  it("shows a save at once and undoes it", async () => {
    const engine = await opened();
    const saving = engine.setSaved(outfit(engine, "a"), true);
    expect(outfit(engine, "a").saved).toBe(true);
    await saving;
    expect(said.at(-1)?.text).toBe("Saved");
    said.at(-1)!.undo!.run();
    expect(outfit(engine, "a").saved).toBe(false);
    await settle();
    expect(server.get("a")!.saved).toBe(false);
  });
  it("goes back when the server refuses, and says why", async () => {
    const engine = await opened();
    api.wearOutfit.mockRejectedValueOnce(new Failure("network"));
    const wearing = engine.wearToday(outfit(engine, "a"));
    expect(outfit(engine, "a").worn_days).toEqual([DAY]);
    await wearing;
    expect(outfit(engine, "a").worn_days).toEqual([]);
    expect(engine.getState().problem).toMatch(/No connection/);
    expect(said).toEqual([]);
  });
  it("ends where the last of two quick taps left it", async () => {
    const engine = await opened();
    const first = held<Outfit>();
    api.saveOutfit.mockReturnValueOnce(first.promise);
    const on = engine.setSaved(outfit(engine, "a"), true, true);
    const off = engine.setSaved(outfit(engine, "a"), false, true);
    await settle();
    expect(api.unsaveOutfit).not.toHaveBeenCalled();
    first.resolve({ ...server.get("a")!, saved: true });
    await on;
    expect(outfit(engine, "a").saved).toBe(false);
    await off;
    expect(outfit(engine, "a").saved).toBe(false);
  });
  it("replaces the outfit worn earlier for the same occasion, and undo brings it back", async () => {
    update("a", { worn_days: [DAY] });
    const engine = await opened();
    engine.startChanging();
    await engine.wearToday(outfit(engine, "b"));
    expect([outfit(engine, "a").worn_days, outfit(engine, "b").worn_days]).toEqual([[], [DAY]]);
    expect(engine.getState().today.changing).toBe(false);
    said.at(-1)!.undo!.run();
    await settle();
    expect([server.get("a")!.worn_days, server.get("b")!.worn_days]).toEqual([[DAY], []]);
  });
  it("keeps what was worn for another occasion", async () => {
    update("a", { worn_days: [DAY], occasion: "office" });
    const engine = await opened();
    await engine.wearToday(outfit(engine, "b"));
    expect(server.get("a")!.worn_days).toEqual([DAY]);
  });
  it("never marks anything as worn by itself", async () => {
    const engine = await opened();
    engine.show("b");
    await engine.setSaved(outfit(engine, "b"), true);
    await engine.swap(outfit(engine, "b"), "base", "x");
    await engine.another();
    expect(api.wearOutfit).not.toHaveBeenCalled();
  });
});

describe("looking for something else", () => {
  it("goes through the plan before asking for new outfits", async () => {
    const engine = await opened();
    await engine.somethingElse();
    expect(engine.getState().today.shownId).toBe("b");
    await engine.somethingElse();
    await engine.somethingElse();
    expect(api.getToday).toHaveBeenLastCalledWith({ day: DAY, hour: 8, another: true });
    expect(engine.getState().today.shownId).toBe("d");
  });
  it("sends a reason, plans again, and can take the reason back", async () => {
    const engine = await opened();
    await engine.turnDown(outfit(engine, "a"), "not_this_item", "a-base");
    expect(api.sendFeedback).toHaveBeenCalledWith("a", { type: "not_this_item", day: DAY, item_id: "a-base" });
    expect(engine.getState().today.shownId).toBe("d");
    said.at(-1)!.undo!.run();
    await settle();
    expect(api.takeBackFeedback).toHaveBeenCalledWith("f1");
  });
  it("changes the occasion at once and back if that fails", async () => {
    const engine = await opened();
    const slow = held<TodayPlan>();
    api.getToday.mockReturnValueOnce(slow.promise);
    engine.chooseOccasion("office");
    expect(engine.getState().today).toMatchObject({ busy: "occasion", plan: { occasion: "office" } });
    slow.reject(new Failure("internal"));
    await settle();
    expect(engine.getState().today).toMatchObject({ busy: null, plan: { occasion: "casual" }, shownId: "a" });
    expect(engine.getState().problem).toBeTruthy();
  });
  it("only listens to the latest occasion", async () => {
    const engine = await opened();
    const [office, gym] = [held<TodayPlan>(), held<TodayPlan>()];
    api.getToday.mockReturnValueOnce(office.promise).mockReturnValueOnce(gym.promise);
    engine.chooseOccasion("office");
    engine.chooseOccasion("gym");
    gym.resolve({ ...plan("d"), occasion: "gym" });
    await settle();
    office.resolve({ ...plan("b"), occasion: "office" });
    await settle();
    expect(engine.getState().today).toMatchObject({ shownId: "d", plan: { occasion: "gym" } });
  });
});

describe("swapping a piece", () => {
  it("stays on the changed outfit and swaps back on undo", async () => {
    const engine = await opened();
    engine.show("b");
    await engine.swap(outfit(engine, "b"), "outerwear", "jacket");
    expect(engine.getState().today.shownId).toBe("d");
    api.swapPiece.mockResolvedValueOnce(plan("a", "b", "c"));
    said.at(-1)!.undo!.run();
    await settle();
    // There was no jacket before, so undo takes it off again.
    expect(api.swapPiece).toHaveBeenLastCalledWith({ day: DAY, outfit_id: "d", slot: "outerwear", item_id: null });
    expect(engine.getState().today.shownId).toBe("b");
  });
  it("lets the changed outfit replace the one it came from once it is worn", async () => {
    update("b", { worn_days: [DAY], occasion: "office" });
    const engine = await opened();
    await engine.swap(outfit(engine, "b"), "base", "tee");
    expect(server.get("b")!.worn_days).toEqual([DAY]);
    await engine.wearToday(outfit(engine, "d"));
    expect(server.get("b")!.worn_days).toEqual([]);
  });
});

describe("a worn day in the past", () => {
  it("is removed without an undo, because it could not be marked again", async () => {
    update("a", { worn_days: ["2026-02-20", DAY] });
    const engine = await opened();
    await engine.unwear(outfit(engine, "a"), "2026-02-20");
    expect(api.unwearOutfit).toHaveBeenCalledWith("a", "2026-02-20");
    expect(outfit(engine, "a").worn_days).toEqual([DAY]);
    expect(said.at(-1)).toEqual({ text: "Removed from Friday 20 February", undo: undefined });
  });
});

describe("explaining", () => {
  it("asks once per outfit and keeps the old words on failure", async () => {
    const engine = await opened();
    api.explainOutfit.mockRejectedValueOnce(new Failure("ai_unavailable"));
    await engine.explain("a");
    await engine.explain("a");
    expect(api.explainOutfit).toHaveBeenCalledTimes(1);
    expect(outfit(engine, "a").explanation).toBe("The colours go together.");
    expect(engine.getState().problem).toBeNull();
    await engine.explain("b");
    expect(outfit(engine, "b").explanation).toBe("Better words.");
  });
});

describe("lists", () => {
  it("drops an unsaved outfit and puts it back in its place on undo", async () => {
    for (const id of ["a", "b", "c"]) update(id, { saved: true });
    const engine = create();
    await engine.loadList("saved");
    const ids = () => listed(engine.getState(), "saved").map(({ id }) => id);
    await engine.setSaved(outfit(engine, "b"), false);
    expect(ids()).toEqual(["a", "c"]);
    said.at(-1)!.undo!.run();
    expect(ids()).toEqual(["a", "b", "c"]);
  });
  it("adds an outfit worn just now to the worn view", async () => {
    const engine = await opened();
    await engine.loadList("worn");
    await engine.wearToday(outfit(engine, "a"));
    expect(listed(engine.getState(), "worn").map(({ id }) => id)).toEqual(["a"]);
  });
  it("drops a deleted garment from every outfit", async () => {
    const engine = await opened();
    engine.removeGarment("a-base");
    expect(outfit(engine, "a").items.map(({ slot }) => slot)).toEqual(["bottom", "footwear"]);
  });
  it("likes and unlikes", async () => {
    const engine = await opened();
    await engine.toggleLike(outfit(engine, "a"));
    expect(engine.getState().liked).toEqual({ a: "f1" });
    await engine.toggleLike(outfit(engine, "a"));
    expect(api.takeBackFeedback).toHaveBeenCalledWith("f1");
    expect(engine.getState().liked).toEqual({});
  });
});
