"use client";

import { createContext, use, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Garment } from "@/lib/domain/garment";
import { createCutout } from "@/lib/images/cutout";
import { prepareImage } from "@/lib/images/prepare";
import { createClient } from "@/lib/supabase/client";
import { api } from "@/lib/ui/api";
import { createCutoutAttempts } from "@/lib/ui/cutout-attempts";
import { Failure, toFailure } from "@/lib/ui/failures";
import { NO_FILTERS, type WardrobeFilters } from "@/lib/ui/filter";
import { deservesSecondLook, isWaitingForTags, replaceAll, upsert } from "@/lib/ui/garment-list";
import { newId } from "@/lib/ui/new-id";
import { createOutfitEngine, type Undo } from "@/lib/ui/outfit-engine";
import { createSessionSet } from "@/lib/ui/session-set";
import { createStore, type Store } from "@/lib/ui/store";
import { createUploadEngine } from "@/lib/ui/upload-engine";

interface WardrobeState {
  status: "loading" | "ready" | "error";
  garments: readonly Garment[];
  error: unknown;
}

export interface Account {
  email: string | null;
  /** Whether the user has agreed to photos being sent to the AI provider. */
  consent: "loading" | "needed" | "given" | "error";
}

export interface Toast {
  id: number;
  text: string;
  undo?: Undo;
}

const REFRESH_AFTER_MS = 5 * 60_000;
const IMAGE_RETRY_MS = 30_000;

/** Everything the pages share. It outlives page changes, and only the parts a component reads re-render it. */
function createApp() {
  const wardrobe = createStore<WardrobeState>({ status: "loading", garments: [], error: null });
  const account = createStore<Account>({ email: null, consent: "loading" });
  const filters = createStore<WardrobeFilters>(NO_FILTERS);
  const toast = createStore<Toast | null>(null);
  const deleted = new Set<string>();
  let loadedAt = 0;
  let toasts = 0;

  const engine = createUploadEngine({
    prepare: async (file) => {
      try {
        return await prepareImage(file);
      } catch (error) {
        throw new Failure("unreadable_photo", error instanceof Error && error.name === "PrepareImageError" ? error.message : undefined);
      }
    },
    upload: api.uploadPhoto,
    tag: api.tagGarment,
    getGarment: api.getGarment,
    cutOut: createCutout,
    putCutout: api.putCutout,
    loadPhoto: async (garment) => {
      const response = await fetch(garment.original_url ?? "");
      if (!response.ok) throw new Error("photo unavailable");
      return response.blob();
    },
    cutoutAttempts: createCutoutAttempts(() => window.localStorage),
    previewUrl: (photo) => URL.createObjectURL(photo),
    releasePreview: (url) => URL.revokeObjectURL(url),
    newId,
    onGarment: put,
  });

  const outfits = createOutfitEngine({
    api,
    now: () => new Date(),
    knownGarment: (id) => wardrobe.get().garments.find((garment) => garment.id === id),
    say,
    explained: createSessionSet("explained-outfits"),
    // Leaving the page would lose photos that are not uploaded yet. The screens say so themselves then.
    onSignedOut: () => {
      if (!engine.hasUnsavedPhotos()) goToSignIn();
    },
  });

  function say(text: string, undo?: Undo) {
    toast.set({ id: ++toasts, text, undo });
  }

  function put(garment: Garment) {
    if (deleted.has(garment.id)) return;
    const state = wardrobe.get();
    wardrobe.set({ ...state, garments: upsert(state.garments, garment, Date.now()) });
  }

  async function load() {
    if (wardrobe.get().status === "error") wardrobe.set({ status: "loading", garments: [], error: null });
    try {
      const garments = await api.listGarments();
      loadedAt = Date.now();
      wardrobe.set({ status: "ready", garments: replaceAll(wardrobe.get().garments, garments, loadedAt), error: null });
      const waiting = [...garments.filter(isWaitingForTags), ...garments.filter(deservesSecondLook)];
      if (waiting.length > 0) engine.pickUp(waiting);
      void engine.fillCutouts(garments);
    } catch (error) {
      if (toFailure(error).code === "unauthenticated" && !engine.hasUnsavedPhotos()) return goToSignIn();
      // A failed background refresh is not worth replacing a working page for.
      if (wardrobe.get().status !== "ready") wardrobe.set({ status: "error", garments: [], error });
    }
  }

  async function loadAccount() {
    account.set({ ...account.get(), consent: "loading" });
    try {
      const supabase = createClient();
      const { data } = await supabase.auth.getSession();
      if (!data.session) return goToSignIn();
      account.set({ ...account.get(), email: data.session.user.email ?? null });
      const profile = await supabase.from("profiles").select("ai_consent_at").eq("id", data.session.user.id).maybeSingle();
      if (profile.error) throw profile.error;
      account.set({ ...account.get(), consent: profile.data?.ai_consent_at ? "given" : "needed" });
    } catch {
      account.set({ ...account.get(), consent: "error" });
    }
  }

  return {
    wardrobe,
    account,
    filters,
    toast,
    engine,
    outfits,
    put,
    say,
    load,
    loadAccount,

    setFilters(change: Partial<WardrobeFilters>) {
      filters.set({ ...filters.get(), ...change });
    },

    async giveConsent() {
      await api.giveConsent();
      account.set({ ...account.get(), consent: "given" });
      engine.resume();
    },

    async deleteGarment(id: string) {
      await api.deleteGarment(id).catch((error: unknown) => {
        // Already gone is what the user wanted.
        if (toFailure(error).code !== "not_found") throw error;
      });
      deleted.add(id);
      engine.removeGarment(id);
      outfits.removeGarment(id);
      const state = wardrobe.get();
      wardrobe.set({ ...state, garments: state.garments.filter((garment) => garment.id !== id) });
    },

    /** Signed image links run out. One reload renews them all. */
    refreshImages() {
      if (Date.now() - loadedAt > IMAGE_RETRY_MS) {
        loadedAt = Date.now();
        void load();
      }
    },

    onVisible() {
      engine.resumeIfNewDay();
      // The user may have just signed in again in another tab.
      if (engine.getState().pause?.reason === "signed_out") engine.resume();
      if (Date.now() - loadedAt > REFRESH_AFTER_MS) void load();
    },
  };
}

type App = ReturnType<typeof createApp>;

/** A full page load on purpose: it clears one person's clothes from memory before the next signs in. */
function goToSignIn() {
  const here = window.location.pathname + window.location.search;
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(`/sign-in?next=${encodeURIComponent(here)}`);
}

const AppContext = createContext<App | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [app] = useState(createApp);
  const started = useRef(false);

  useEffect(() => {
    if (!started.current) {
      started.current = true;
      void app.load();
      void app.loadAccount();
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") app.onVisible();
    };
    const onLeave = (event: BeforeUnloadEvent) => {
      if (app.engine.hasUnsavedPhotos()) event.preventDefault();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("beforeunload", onLeave);
    };
  }, [app]);

  return <AppContext value={app}>{children}</AppContext>;
}

export function useApp(): App {
  const app = use(AppContext);
  if (!app) throw new Error("useApp needs AppProvider above it");
  return app;
}

function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.getInitial);
}

export const useWardrobe = () => useStore(useApp().wardrobe);
export const useAccount = () => useStore(useApp().account);
export const useFilters = () => useStore(useApp().filters);
export const useToast = () => useStore(useApp().toast);

export function useQueue() {
  const { engine } = useApp();
  return useSyncExternalStore(engine.subscribe, engine.getState, engine.getInitialState);
}

export function useOutfits() {
  const { outfits } = useApp();
  return useSyncExternalStore(outfits.subscribe, outfits.getState, outfits.getInitialState);
}

export function useGarment(id: string): Garment | undefined {
  const { wardrobe } = useApp();
  const find = useCallback(() => wardrobe.get().garments.find((garment) => garment.id === id), [wardrobe, id]);
  return useSyncExternalStore(wardrobe.subscribe, find, () => undefined);
}
