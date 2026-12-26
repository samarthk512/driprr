import type { Garment } from "@/lib/domain/garment";
import { failureCopy, toFailure } from "./failures";
import { EMPTY_QUEUE, nextWork, reduceQueue, summarise, type QueueEvent, type QueueItem, type QueueState } from "./queue";
import { createStore } from "./store";

export interface EngineDeps {
  prepare(file: File): Promise<Blob>;
  upload(photo: Blob, clientUploadId: string): Promise<Garment>;
  tag(id: string): Promise<Garment>;
  getGarment(id: string): Promise<Garment>;
  /** Null when there is no good cutout. */
  cutOut(photo: Blob): Promise<Blob | null>;
  putCutout(id: string, cutout: Blob): Promise<Garment>;
  /** Downloads a photo that was uploaded in an earlier visit, so its cutout can still be made. */
  loadPhoto(garment: Garment): Promise<Blob>;
  cutoutAttempts: { worthTrying(garmentId: string): boolean; record(garmentId: string): void };
  previewUrl(photo: Blob): string;
  releasePreview(url: string): void;
  newId(): string;
  onGarment(garment: Garment): void;
}

const MIN_WAIT_S = 5;
const DEFAULT_WAIT_S = 30;
/** How often to look at a photo that another tab is already tagging. */
const POLL_MS = 5_000;
const MAX_POLLS = 30;
const MAX_CUTOUTS_PER_VISIT = 12;

const utcDay = (time: number) => new Date(time).toISOString().slice(0, 10);
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Runs the upload queue. It lives above the pages, so moving around the app does not interrupt it. */
export function createUploadEngine(deps: EngineDeps) {
  const store = createStore<QueueState>(EMPTY_QUEUE);
  const files = new Map<string, File>();
  const photos = new Map<string, Blob>();
  const cutouts = new Map<string, Promise<Blob | null>>();
  let fillingCutouts = false;
  let wakeUp: ReturnType<typeof setTimeout> | undefined;

  const find = (key: string) => store.get().items.find((item) => item.key === key);

  function send(event: QueueEvent) {
    store.set(reduceQueue(store.get(), event));
    pump();
  }

  function pump() {
    const { uploads, tag } = nextWork(store.get());
    for (const item of uploads) {
      // Marked before anything asynchronous, so a slot cannot be handed out twice.
      store.set(reduceQueue(store.get(), { type: "preparing", key: item.key }));
      void upload(item);
    }
    if (tag) {
      store.set(reduceQueue(store.get(), { type: "tagging", key: tag.key }));
      void tagOne(tag);
    }
  }

  async function upload({ key }: QueueItem) {
    try {
      let photo = photos.get(key);
      if (!photo) {
        const file = files.get(key);
        if (!file) throw new Error("photo is gone");
        photo = await deps.prepare(file);
        photos.set(key, photo);
      }
      if (!find(key)) return forget(key);
      // Starts alongside the upload. A failure only means the original photo stays on show.
      if (!cutouts.has(key)) cutouts.set(key, deps.cutOut(photo).catch(() => null));
      send({ type: "prepared", key, previewUrl: find(key)?.previewUrl ?? deps.previewUrl(photo) });

      const garment = await deps.upload(photo, key);
      deps.onGarment(garment);
      void attachCutout(key, garment.id);
      files.delete(key);
      photos.delete(key);
      send({ type: "uploaded", key, garmentId: garment.id });
    } catch (error) {
      const failure = toFailure(error);
      if (failure.code === "consent_required") send({ type: "held", key, stage: "queued", pause: { reason: "consent" } });
      else if (failure.code === "unauthenticated") send({ type: "held", key, stage: "queued", pause: { reason: "signed_out" } });
      else send({ type: "failed", key, error: failureCopy(failure), retryFrom: "queued" });
    }
  }

  async function attachCutout(key: string, garmentId: string) {
    try {
      const cutout = await cutouts.get(key);
      if (cutout) deps.onGarment(await deps.putCutout(garmentId, cutout));
      else deps.cutoutAttempts.record(garmentId);
    } catch {
      // Deliberately quiet: the garment is complete without a cutout.
    } finally {
      cutouts.delete(key);
    }
  }

  async function tagOne({ key, garmentId }: QueueItem) {
    if (!garmentId) return;
    try {
      const garment = await tagPatiently(garmentId);
      deps.onGarment(garment);
      if (garment.processing_status === "failed") {
        send({
          type: "failed",
          key,
          error: garment.processing_error ?? "This photo could not be tagged. Try again.",
          retryFrom: "waiting",
        });
      } else {
        send({ type: "tagged", key });
      }
    } catch (error) {
      const failure = toFailure(error);
      switch (failure.code) {
        case "rate_limited": {
          const seconds = Math.max(MIN_WAIT_S, failure.retryAfterSeconds ?? DEFAULT_WAIT_S);
          send({ type: "held", key, stage: "waiting", pause: { reason: "busy", until: Date.now() + seconds * 1000 } });
          clearTimeout(wakeUp);
          wakeUp = setTimeout(() => send({ type: "resumed" }), seconds * 1000);
          return;
        }
        case "quota_exceeded":
          return send({ type: "held", key, stage: "waiting", pause: { reason: "daily_limit", since: Date.now() } });
        case "consent_required":
          return send({ type: "held", key, stage: "waiting", pause: { reason: "consent" } });
        case "unauthenticated":
          return send({ type: "held", key, stage: "waiting", pause: { reason: "signed_out" } });
        case "not_found":
          return send({ type: "removed", keys: [key] });
        default:
          send({ type: "failed", key, error: failureCopy(failure), retryFrom: "waiting" });
          // The server has marked the row as failed, so the grid should say so too.
          await deps.getGarment(garmentId).then(deps.onGarment, () => {});
      }
    }
  }

  /** Another tab, or a request that timed out, may still be tagging this photo. */
  async function tagPatiently(garmentId: string): Promise<Garment> {
    for (let polls = 0; ; polls++) {
      try {
        return await deps.tag(garmentId);
      } catch (error) {
        if (toFailure(error).code !== "already_processing" || polls >= MAX_POLLS) throw error;
      }
      await sleep(POLL_MS);
      const garment = await deps.getGarment(garmentId);
      if (garment.processing_status === "needs_review" || garment.processing_status === "ready") return garment;
    }
  }

  function forget(key: string) {
    const item = find(key);
    if (item?.previewUrl) deps.releasePreview(item.previewUrl);
    files.delete(key);
    photos.delete(key);
    if (!item) cutouts.delete(key);
  }

  function remove(keys: readonly string[]) {
    keys.forEach(forget);
    send({ type: "removed", keys });
  }

  return {
    subscribe: store.subscribe,
    getState: store.get,
    getInitialState: store.getInitial,

    add(chosen: readonly File[]) {
      const added = chosen.map((file) => {
        const key = deps.newId();
        files.set(key, file);
        return { key, label: file.name || "Photo" };
      });
      send({ type: "added", photos: added });
    },

    /** Finishes photos from an earlier visit that reached the server but were never tagged. */
    pickUp(garments: readonly Garment[]) {
      send({ type: "picked_up", garments });
    },

    /**
     * Makes cutouts that were lost because the page was closed too soon.
     * One at a time, so a phone does not hold every photo in memory at once.
     */
    async fillCutouts(garments: readonly Garment[]) {
      if (fillingCutouts) return;
      fillingCutouts = true;
      const missing = garments.filter(
        (garment) =>
          !garment.cutout_url &&
          garment.original_url &&
          !cutouts.has(garment.client_upload_id) &&
          deps.cutoutAttempts.worthTrying(garment.id),
      );
      for (const garment of missing.slice(0, MAX_CUTOUTS_PER_VISIT)) {
        try {
          const cutout = await deps.cutOut(await deps.loadPhoto(garment));
          if (cutout) deps.onGarment(await deps.putCutout(garment.id, cutout));
          else deps.cutoutAttempts.record(garment.id);
        } catch {
          // Quiet for the same reason as above.
        }
      }
      fillingCutouts = false;
    },

    /** Puts one garment through tagging again. */
    tagAgain(garment: Garment) {
      remove(store.get().items.filter((item) => item.garmentId === garment.id).map((item) => item.key));
      send({ type: "picked_up", garments: [garment] });
    },

    retry(keys: readonly string[]) {
      send({ type: "retried", keys });
    },

    retryAll() {
      send({ type: "retried", keys: store.get().items.filter((item) => item.stage === "failed").map((item) => item.key) });
    },

    remove,

    removeGarment(garmentId: string) {
      remove(store.get().items.filter((item) => item.garmentId === garmentId).map((item) => item.key));
    },

    clearFinished() {
      store.get().items.filter((item) => item.stage === "done").forEach((item) => forget(item.key));
      send({ type: "finished_cleared" });
    },

    /** Lifts a consent, sign-in or daily pause. A "busy" pause lifts itself. */
    resume() {
      const { pause } = store.get();
      if (pause && pause.reason !== "busy") send({ type: "resumed" });
    },

    /** For a tab left open overnight: the daily limit is counted in UTC days. */
    resumeIfNewDay() {
      const { pause } = store.get();
      if (pause?.reason === "daily_limit" && utcDay(pause.since) !== utcDay(Date.now())) send({ type: "resumed" });
    },

    hasUnsavedPhotos: () => summarise(store.get()).unsaved > 0,
  };
}

export type UploadEngine = ReturnType<typeof createUploadEngine>;
