import type { Garment } from "@/lib/domain/garment";

export const MAX_UPLOADS = 2;

/**
 * queued -> preparing -> uploading -> waiting -> tagging -> done
 * Any working step can end in `failed`, which a retry sends back to the step that failed.
 */
export type Stage = "queued" | "preparing" | "uploading" | "waiting" | "tagging" | "done" | "failed";

export interface QueueItem {
  /** Also the `client_upload_id`, so a retried upload can never create a second garment. */
  key: string;
  label: string;
  stage: Stage;
  garmentId: string | null;
  /** Small picture for the list, once the photo has been prepared. */
  previewUrl: string | null;
  error: string | null;
  /** Where a retry starts again. */
  retryFrom: "queued" | "waiting" | null;
}

/** Tagging stops for everyone at once: the limits belong to the account, not to one photo. */
export type Pause =
  | { reason: "busy"; until: number }
  | { reason: "daily_limit"; since: number }
  | { reason: "consent" }
  | { reason: "signed_out" };

export interface QueueState {
  items: readonly QueueItem[];
  pause: Pause | null;
}

export const EMPTY_QUEUE: QueueState = { items: [], pause: null };

export type QueueEvent =
  | { type: "added"; photos: readonly { key: string; label: string }[] }
  | { type: "picked_up"; garments: readonly Pick<Garment, "id" | "client_upload_id" | "name">[] }
  | { type: "preparing"; key: string }
  | { type: "prepared"; key: string; previewUrl: string | null }
  | { type: "uploaded"; key: string; garmentId: string }
  | { type: "tagging"; key: string }
  | { type: "tagged"; key: string }
  | { type: "failed"; key: string; error: string; retryFrom: "queued" | "waiting" }
  | { type: "held"; key: string; stage: "queued" | "waiting"; pause: Pause }
  | { type: "resumed" }
  | { type: "retried"; keys: readonly string[] }
  | { type: "removed"; keys: readonly string[] }
  | { type: "finished_cleared" };

function patch(state: QueueState, key: string, change: Partial<QueueItem>): QueueState {
  return { ...state, items: state.items.map((item) => (item.key === key ? { ...item, ...change } : item)) };
}

export function reduceQueue(state: QueueState, event: QueueEvent): QueueState {
  switch (event.type) {
    case "added": {
      const fresh = event.photos.map(
        (photo): QueueItem => ({ ...photo, stage: "queued", garmentId: null, previewUrl: null, error: null, retryFrom: null }),
      );
      return { ...state, items: [...state.items, ...fresh] };
    }
    case "picked_up": {
      const known = new Set(state.items.flatMap((item) => [item.key, item.garmentId]));
      const fresh = event.garments
        .filter((garment) => !known.has(garment.id) && !known.has(garment.client_upload_id))
        .map(
          (garment): QueueItem => ({
            key: garment.client_upload_id,
            label: garment.name ?? "Photo added earlier",
            stage: "waiting",
            garmentId: garment.id,
            previewUrl: null,
            error: null,
            retryFrom: null,
          }),
        );
      return fresh.length === 0 ? state : { ...state, items: [...state.items, ...fresh] };
    }
    case "preparing":
      return patch(state, event.key, { stage: "preparing", error: null, retryFrom: null });
    case "prepared":
      return patch(state, event.key, { stage: "uploading", previewUrl: event.previewUrl });
    case "uploaded":
      return patch(state, event.key, { stage: "waiting", garmentId: event.garmentId });
    case "tagging":
      return patch(state, event.key, { stage: "tagging" });
    case "tagged":
      return patch(state, event.key, { stage: "done" });
    case "failed":
      return patch(state, event.key, { stage: "failed", error: event.error, retryFrom: event.retryFrom });
    case "held":
      return { ...patch(state, event.key, { stage: event.stage }), pause: event.pause };
    case "resumed":
      return { ...state, pause: null };
    case "retried":
      return {
        ...state,
        items: state.items.map((item) =>
          event.keys.includes(item.key) && item.stage === "failed"
            ? { ...item, stage: item.retryFrom ?? "queued", error: null, retryFrom: null }
            : item,
        ),
      };
    case "removed":
      return { ...state, items: state.items.filter((item) => !event.keys.includes(item.key)) };
    case "finished_cleared":
      return { ...state, items: state.items.filter((item) => item.stage !== "done") };
  }
}

const inStage = (state: QueueState, ...stages: Stage[]) => state.items.filter((item) => stages.includes(item.stage));

/** Without consent or a session nothing can go on. The two tagging limits do not stop uploads. */
const stopsUploads = ({ pause }: QueueState) => pause?.reason === "consent" || pause?.reason === "signed_out";

/** What may start now: uploads fill two slots, tagging has exactly one. */
export function nextWork(state: QueueState): { uploads: QueueItem[]; tag: QueueItem | null } {
  const free = stopsUploads(state) ? 0 : MAX_UPLOADS - inStage(state, "preparing", "uploading").length;
  return {
    uploads: inStage(state, "queued").slice(0, Math.max(0, free)),
    tag: state.pause || inStage(state, "tagging").length > 0 ? null : (inStage(state, "waiting")[0] ?? null),
  };
}

export interface QueueSummary {
  total: number;
  done: number;
  failed: number;
  /** Not on the server yet, so closing the tab would lose them. */
  unsaved: number;
  /** Saved, only the tags are missing. */
  untagged: number;
  active: boolean;
}

export function summarise(state: QueueState): QueueSummary {
  const unsaved =
    inStage(state, "queued", "preparing", "uploading").length +
    state.items.filter((item) => item.stage === "failed" && item.garmentId === null).length;
  const untagged = inStage(state, "waiting", "tagging").length;
  const moving =
    inStage(state, "preparing", "uploading", "tagging").length > 0 || (!stopsUploads(state) && inStage(state, "queued").length > 0);
  const willMove = untagged > 0 && (state.pause === null || state.pause.reason === "busy");
  return {
    total: state.items.length,
    done: inStage(state, "done").length,
    failed: inStage(state, "failed").length,
    unsaved,
    untagged,
    active: moving || willMove,
  };
}

export function formatWait(seconds: number): string {
  if (seconds < 90) return `${Math.max(1, Math.ceil(seconds))} seconds`.replace(/^1 seconds$/, "1 second");
  return `${Math.ceil(seconds / 60)} minutes`;
}
