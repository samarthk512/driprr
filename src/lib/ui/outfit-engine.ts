import type { Garment } from "@/lib/domain/garment";
import type { FeedbackType, Occasion, Outfit, Slot, TodayPlan } from "@/lib/domain/outfit";
import type { OutfitView, TodayQuery } from "./api";
import { failureCopy, toFailure } from "./failures";
import { keepUrl } from "./garment-list";
import { dayInSentence, localDay } from "./outfit-text";
import { createStore } from "./store";

export interface Undo {
  label: "Undo";
  run: () => void;
}

export interface OutfitEngineDeps {
  api: {
    getToday(query: TodayQuery): Promise<TodayPlan>;
    swapPiece(body: { day: string; outfit_id: string; slot: Slot; item_id: string | null }): Promise<TodayPlan>;
    listOutfits(view: OutfitView): Promise<Outfit[]>;
    saveOutfit(id: string, name?: string | null): Promise<Outfit>;
    unsaveOutfit(id: string): Promise<Outfit>;
    wearOutfit(id: string, day: string): Promise<Outfit>;
    unwearOutfit(id: string, day: string): Promise<Outfit>;
    explainOutfit(id: string): Promise<Outfit>;
    sendFeedback(id: string, body: { type: FeedbackType; item_id?: string; day: string }): Promise<string>;
    takeBackFeedback(id: string): Promise<void>;
  };
  now: () => Date;
  /** The garment as the wardrobe has it, whose picture is probably already downloaded. */
  knownGarment: (id: string) => Garment | undefined;
  say: (text: string, undo?: Undo) => void;
  /** Outfits whose explanation was asked for in this browser session, reloads included. Each question costs daily quota. */
  explained: { has(id: string): boolean; add(id: string): void };
  onSignedOut: () => void;
}

type Plan = Omit<TodayPlan, "outfits"> & { outfitIds: readonly string[] };

export interface ListState {
  status: "idle" | "loading" | "ready" | "error";
  ids: readonly string[];
  error: unknown;
}

export interface OutfitState {
  byId: Readonly<Record<string, Outfit>>;
  today: {
    status: "loading" | "ready" | "error";
    plan: Plan | null;
    error: unknown;
    /** The outfit on show, one of the plan's. */
    shownId: string | null;
    busy: "occasion" | "another" | "swap" | null;
    /** Looking for something else although an outfit was already worn today. */
    changing: boolean;
  };
  saved: ListState;
  worn: ListState;
  /** Outfit id to feedback id, for likes given since the page was opened. */
  liked: Readonly<Record<string, string>>;
  /** What went wrong with the last action, in words for the user. */
  problem: string | null;
}

const IDLE: ListState = { status: "idle", ids: [], error: null };
const INITIAL: OutfitState = {
  byId: {},
  today: { status: "loading", plan: null, error: null, shownId: null, busy: null, changing: false },
  saved: IDLE,
  worn: IDLE,
  liked: {},
  problem: null,
};

/**
 * Everything the outfit screens do. An outfit lives here once, so saving it on one screen shows on all of them.
 * Saving, wearing and renaming show at once, and go back to what the server last confirmed if it refuses.
 */
export function createOutfitEngine(deps: OutfitEngineDeps) {
  const store = createStore<OutfitState>(INITIAL);
  const confirmed = new Map<string, Outfit>();
  /** Changes of one outfit go out one after the other, so a quick on and off ends as off. */
  const lines = new Map<string, Promise<unknown>>();
  const pending = new Map<string, number>();
  const lastChange = new Map<string, number>();
  /** The outfit worn today that a swap started from. The swapped one replaces it if it is worn too. */
  let swappedFrom: string | null = null;
  let clock = 0;
  let planRequest = 0;
  let planLoadedAt = -Infinity;
  /** The day being loaded for the first time, so that two visits in a row ask once. */
  let opening: string | null = null;

  const get = store.get;
  const today = () => localDay(deps.now());
  const set = (change: Partial<OutfitState>) => store.set({ ...get(), ...change });
  const setToday = (change: Partial<OutfitState["today"]>) => set({ today: { ...get().today, ...change } });

  function withKnownPictures(next: Outfit): Outfit {
    const now = deps.now().getTime();
    const before = get().byId[next.id];
    return {
      ...next,
      items: next.items.map(({ slot, garment }) => {
        const current = before?.items.find((item) => item.garment.id === garment.id)?.garment ?? deps.knownGarment(garment.id);
        if (!current) return { slot, garment };
        return {
          slot,
          garment: {
            ...garment,
            original_url: keepUrl(current.original_url, garment.original_url, now),
            cutout_url: keepUrl(current.cutout_url, garment.cutout_url, now),
          },
        };
      }),
    };
  }

  /** `asOf` is when the request left. A change made since then is newer than the answer. */
  function takeIn(outfits: readonly Outfit[], asOf: number) {
    const byId = { ...get().byId };
    for (const next of outfits) {
      const mine = byId[next.id];
      if (mine && ((pending.get(next.id) ?? 0) > 0 || (lastChange.get(next.id) ?? 0) > asOf)) {
        const { saved, name, worn_days } = mine;
        byId[next.id] = { ...withKnownPictures(next), saved, name, worn_days };
      } else {
        confirmed.set(next.id, next);
        byId[next.id] = withKnownPictures(next);
      }
    }
    set({ byId });
  }

  function patch(id: string, change: Partial<Outfit>) {
    const outfit = get().byId[id];
    if (outfit) set({ byId: { ...get().byId, [id]: { ...outfit, ...change } } });
  }

  function fail(error: unknown) {
    if (toFailure(error).code === "unauthenticated") deps.onSignedOut();
    set({ problem: toFailure(error).code === "not_found" ? "This outfit is no longer there." : failureCopy(error) });
  }

  /** Shows the change at once and sends it. On refusal the outfit goes back to what the server last said. */
  async function change(outfit: Outfit, optimistic: Partial<Outfit>, send: () => Promise<Outfit>): Promise<boolean> {
    const { id } = outfit;
    if (!get().byId[id]) set({ byId: { ...get().byId, [id]: outfit } });
    if (!confirmed.has(id)) confirmed.set(id, outfit);
    set({ problem: null });
    patch(id, optimistic);
    lastChange.set(id, ++clock);
    pending.set(id, (pending.get(id) ?? 0) + 1);

    const turn = (lines.get(id) ?? Promise.resolve()).then(send);
    lines.set(id, turn.catch(() => {}));
    let ok = false;
    try {
      confirmed.set(id, await turn);
      ok = true;
    } catch (error) {
      fail(error);
    }
    pending.set(id, pending.get(id)! - 1);
    lastChange.set(id, ++clock);
    // With another change on its way, what is on screen is newer than this answer.
    if (pending.get(id) === 0) {
      const { saved, name, worn_days } = confirmed.get(id)!;
      patch(id, { saved, name, worn_days });
    }
    return ok;
  }

  function applyPlan(plan: TodayPlan, asOf: number, shownId: string | null) {
    takeIn(plan.outfits, asOf);
    const { outfits, ...rest } = plan;
    const ids = outfits.map((outfit) => outfit.id);
    setToday({
      status: "ready",
      plan: { ...rest, outfitIds: ids },
      error: null,
      busy: null,
      shownId: shownId && ids.includes(shownId) ? shownId : (ids[0] ?? null),
    });
    planLoadedAt = deps.now().getTime();
  }

  const wornIn = (plan: TodayPlan) => plan.outfits.find((outfit) => outfit.worn_days.includes(plan.day))?.id ?? null;

  /** Only the latest request may change the plan. */
  async function plan(query: Pick<TodayQuery, "occasion" | "another">, kind: "open" | "refresh" | "occasion" | "another") {
    const turn = ++planRequest;
    const asOf = clock;
    const before = get().today;
    opening = kind === "open" ? today() : null;
    if (kind === "open") setToday({ status: "loading", plan: null, shownId: null, error: null, busy: null, changing: false });
    if (kind === "occasion" || kind === "another") {
      set({ problem: null });
      setToday({ busy: kind, plan: before.plan && query.occasion ? { ...before.plan, occasion: query.occasion } : before.plan });
    }
    try {
      const next = await deps.api.getToday({ day: today(), hour: deps.now().getHours(), ...query });
      if (turn !== planRequest) return false;
      opening = null;
      if (kind !== "refresh") {
        swappedFrom = null;
        setToday({ changing: kind === "another" });
      }
      const { shownId: shown, changing } = get().today;
      const shownId = kind === "another" ? null : kind === "refresh" && changing ? shown : (wornIn(next) ?? (kind === "refresh" ? shown : null));
      applyPlan(next, asOf, shownId);
      return true;
    } catch (error) {
      if (turn !== planRequest) return false;
      opening = null;
      if (toFailure(error).code === "unauthenticated") deps.onSignedOut();
      // A refresh nobody asked for is not worth replacing a working screen for.
      if (kind === "refresh") return false;
      if (kind === "open") setToday({ status: "error", error });
      else {
        setToday({ busy: null, plan: before.plan });
        fail(error);
      }
      return false;
    }
  }

  const engine = {
    getState: get,
    getInitialState: store.getInitial,
    subscribe: store.subscribe,

    /** Called whenever the home screen comes into view. Loads the first time and on a new day, else refreshes quietly. */
    openToday(maxAgeMs = 2_000) {
      const { plan: current, status, busy } = get().today;
      if (!current || current.day !== today() || status === "error") {
        if (opening !== today()) void plan({}, "open");
        return;
      }
      if (busy === null && deps.now().getTime() - planLoadedAt > maxAgeMs) void plan({}, "refresh");
    },
    /** The city changed, or the user asked to try again. */
    reloadToday: () => void plan({}, get().today.plan ? "refresh" : "open"),

    show(id: string) {
      if (get().today.plan?.outfitIds.includes(id)) setToday({ shownId: id });
    },
    startChanging() {
      setToday({ changing: true });
    },
    chooseOccasion(occasion: Occasion) {
      if (get().today.plan?.occasion !== occasion) void plan({ occasion }, "occasion");
    },
    another: () => plan({ another: true }, "another"),

    /** The next outfit of today's plan, or new ones after the last. */
    async somethingElse() {
      const ids = get().today.plan?.outfitIds ?? [];
      const next = ids[ids.indexOf(get().today.shownId ?? "") + 1];
      setToday({ changing: true });
      if (next) setToday({ shownId: next });
      else await engine.another();
    },

    clearProblem() {
      if (get().problem) set({ problem: null });
    },

    async swap(outfit: Outfit, slot: Slot, itemId: string | null, undoing = false): Promise<boolean> {
      const { plan: current } = get().today;
      if (!current) return false;
      const turn = ++planRequest;
      const asOf = clock;
      const before = outfit.items.find((item) => item.slot === slot)?.garment.id ?? null;
      const position = current.outfitIds.indexOf(outfit.id);
      set({ problem: null });
      setToday({ busy: "swap" });
      try {
        const next = await deps.api.swapPiece({ day: current.day, outfit_id: outfit.id, slot, item_id: itemId });
        if (turn !== planRequest) return false;
        if (outfit.worn_days.includes(current.day)) swappedFrom = outfit.id;
        const swapped = next.outfits[Math.max(0, position)] ?? next.outfits[0];
        setToday({ changing: true });
        applyPlan(next, asOf, swapped?.id ?? null);
        if (undoing || !swapped) deps.say("Changed back");
        else {
          deps.say(itemId ? "Swapped" : "Taken off", {
            label: "Undo",
            run: () => void engine.swap(swapped, slot, before, true),
          });
        }
        return true;
      } catch (error) {
        if (turn !== planRequest) return false;
        setToday({ busy: null });
        fail(error);
        return false;
      }
    },

    async setSaved(outfit: Outfit, saved: boolean, quiet = false) {
      const ok = await (saved
        ? change(outfit, { saved: true }, () => deps.api.saveOutfit(outfit.id, outfit.name ?? undefined))
        : change(outfit, { saved: false }, () => deps.api.unsaveOutfit(outfit.id)));
      if (!ok) return;
      const list = get().saved;
      if (saved && !list.ids.includes(outfit.id)) set({ saved: { ...list, ids: [outfit.id, ...list.ids] } });
      if (quiet) return;
      deps.say(saved ? "Saved" : "No longer saved", {
        label: "Undo",
        run: () => void engine.setSaved(outfit, !saved, true),
      });
    },

    rename(outfit: Outfit, name: string | null) {
      return change(outfit, { name, saved: true }, () => deps.api.saveOutfit(outfit.id, name));
    },

    /** Only ever called because the user said so. Replaces another outfit worn today for the same occasion. */
    async wearToday(outfit: Outfit, quiet = false) {
      const day = today();
      const { byId } = get();
      const replaced = Object.values(byId).filter(
        (other) =>
          other.id !== outfit.id &&
          other.worn_days.includes(day) &&
          (other.id === swappedFrom || other.occasion === outfit.occasion),
      );
      const ok = await change(outfit, { worn_days: [...new Set([...outfit.worn_days, day])] }, () =>
        deps.api.wearOutfit(outfit.id, day),
      );
      if (!ok) return;
      swappedFrom = null;
      setToday({ changing: false });
      for (const other of replaced) await engine.unwear(other, day, true);
      if (quiet) return;
      deps.say(replaced.length > 0 ? "Changed. Marked as worn today" : "Marked as worn today", {
        label: "Undo",
        run: () => {
          void engine.unwear(get().byId[outfit.id] ?? outfit, day, true);
          for (const other of replaced) void engine.wearToday(get().byId[other.id] ?? other, true);
        },
      });
    },

    async unwear(outfit: Outfit, day = today(), quiet = false): Promise<boolean> {
      const ok = await change(outfit, { worn_days: outfit.worn_days.filter((worn) => worn !== day) }, () =>
        deps.api.unwearOutfit(outfit.id, day),
      );
      if (!ok || quiet) return ok;
      // A day in the past can be removed but not marked again, so there is no way back to offer.
      if (day !== today()) deps.say(`Removed from ${dayInSentence(day, today())}`);
      else deps.say("No longer marked as worn", { label: "Undo", run: () => void engine.wearToday(outfit, true) });
      return true;
    },

    async toggleLike(outfit: Outfit) {
      const { [outfit.id]: given, ...others } = get().liked;
      set({ problem: null });
      try {
        if (given) {
          set({ liked: others });
          await deps.api.takeBackFeedback(given);
        } else {
          const id = await deps.api.sendFeedback(outfit.id, { type: "like", day: today() });
          set({ liked: { ...get().liked, [outfit.id]: id } });
          deps.say("Noted. You will see more like this");
        }
      } catch (error) {
        if (given && toFailure(error).code !== "not_found") set({ liked: { ...get().liked, [outfit.id]: given } });
        fail(error);
      }
    },

    /** The feedback was deleted as a whole, likes included. */
    forgetLikes() {
      set({ liked: {} });
    },

    /** Turns an outfit down with a reason, then looks for one that takes the reason into account. */
    async turnDown(outfit: Outfit, type: Exclude<FeedbackType, "like">, itemId?: string): Promise<boolean> {
      set({ problem: null });
      let feedbackId: string;
      try {
        feedbackId = await deps.api.sendFeedback(outfit.id, { type, day: today(), ...(itemId ? { item_id: itemId } : null) });
      } catch (error) {
        fail(error);
        return false;
      }
      const found = await engine.another();
      deps.say(found ? "Noted. Here is another one" : "Noted", {
        label: "Undo",
        run: () => {
          deps.api.takeBackFeedback(feedbackId).then(() => deps.say("Your feedback was taken back"), fail);
        },
      });
      return true;
    },

    /** Better wording, if it can be had. Once per outfit, and nobody is told when it does not work out. */
    async explain(id: string) {
      const outfit = get().byId[id];
      if (!outfit || outfit.explanation_ai || deps.explained.has(id)) return;
      deps.explained.add(id);
      try {
        const next = await deps.api.explainOutfit(id);
        if (next.explanation_ai) patch(id, { explanation: next.explanation, explanation_ai: true });
      } catch {
        // The engine's own text stays.
      }
    },

    async loadList(view: OutfitView) {
      const list = get()[view];
      if (list.status === "loading") return;
      const asOf = clock;
      if (list.status !== "ready") set({ [view]: { ...list, status: "loading", error: null } });
      try {
        const outfits = await deps.api.listOutfits(view);
        takeIn(outfits, asOf);
        set({ [view]: { status: "ready", ids: outfits.map((outfit) => outfit.id), error: null } });
      } catch (error) {
        if (toFailure(error).code === "unauthenticated") deps.onSignedOut();
        if (get()[view].status !== "ready") set({ [view]: { ...list, status: "error", error } });
      }
    },

    /** A deleted garment drops out of every outfit, here as on the server. */
    removeGarment(garmentId: string) {
      const byId = Object.fromEntries(
        Object.entries(get().byId).map(([id, outfit]) => [
          id,
          outfit.items.some((item) => item.garment.id === garmentId)
            ? { ...outfit, items: outfit.items.filter((item) => item.garment.id !== garmentId) }
            : outfit,
        ]),
      );
      set({ byId });
    },
  };

  return engine;
}

export type OutfitEngine = ReturnType<typeof createOutfitEngine>;

/** Outfits still in the view. One that was just unsaved leaves it, and comes back to its place on undo. */
export function listed(state: OutfitState, view: OutfitView): Outfit[] {
  if (view === "saved") {
    return state.saved.ids.flatMap((id) => (state.byId[id]?.saved ? [state.byId[id]] : []));
  }
  const listedIds = new Set(state.worn.ids);
  const others = Object.values(state.byId).filter((outfit) => outfit.worn_days.length > 0 && !listedIds.has(outfit.id));
  return [...others, ...state.worn.ids.flatMap((id) => state.byId[id] ?? [])].filter((outfit) => outfit.worn_days.length > 0);
}

/** The plan with its outfits put back in. */
export function planOf(state: OutfitState): TodayPlan | null {
  const { plan } = state.today;
  if (!plan) return null;
  const { outfitIds, ...rest } = plan;
  return { ...rest, outfits: outfitIds.flatMap((id) => state.byId[id] ?? []) };
}
