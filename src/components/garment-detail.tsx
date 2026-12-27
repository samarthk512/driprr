"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { ATTRIBUTE_FIELDS, type AttributeField, type Garment, type GarmentPatch } from "@/lib/domain/garment";
import { AVAILABILITIES, type Availability } from "@/lib/domain/taxonomy";
import { api } from "@/lib/ui/api";
import { failureCopy, toFailure } from "@/lib/ui/failures";
import { AVAILABILITY_LABELS, garmentName } from "@/lib/ui/labels";
import { useApp, useGarment, useQueue, useWardrobe } from "./app-provider";
import { AttributeRows } from "./attribute-rows";
import { BackLink } from "./back-link";
import { Button, LinkButton } from "./button";
import { DeleteDialog } from "./delete-dialog";
import { CubeIcon, PhotosIcon, RedoIcon, Spinner, TrashIcon } from "./icons";
import { ModelViewer, StageNote } from "./model-viewer";
import { Notice } from "./notice";
import { PicturesFor3d } from "./pictures-for-3d";
import { PhotoStage } from "./photo-stage";
import { useDraft } from "./use-draft";
import { useModel } from "./use-model";
import { useSolid } from "./use-solid";

const STAGE = "mt-1 h-[52svh] lg:h-[calc(100dvh-10rem)]";
const LAYOUT = "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:gap-12";

export function GarmentDetailSkeleton() {
  return (
    <div className={LAYOUT} aria-busy>
      <p role="status" className="sr-only">
        Loading this item
      </p>
      <div aria-hidden className="animate-pulse">
        <div className="mt-12 h-[52svh] rounded-md bg-line/60 lg:h-[calc(100dvh-10rem)]" />
      </div>
      <div aria-hidden className="mt-5 animate-pulse space-y-4 lg:mt-12">
        <div className="h-8 w-2/3 rounded-sm bg-line/60" />
        <div className="h-64 rounded-sm bg-line/40" />
      </div>
    </div>
  );
}

export function GarmentDetail({ id }: { id: string }) {
  const { status, error } = useWardrobe();
  const garment = useGarment(id);
  const app = useApp();

  if (garment) return <Detail garment={garment} />;
  if (status === "loading") return <GarmentDetailSkeleton />;
  const failed = status === "error";
  return (
    <div className="mx-auto max-w-md py-16">
      <h1 className="type-wide text-2xl">{failed ? "This item did not load" : "This item is not in your wardrobe"}</h1>
      <p className="mt-3 text-muted">{failed ? failureCopy(error) : "It may have been deleted."}</p>
      <div className="mt-6 flex gap-3">
        {failed && <Button onClick={() => void app.load()}>Try again</Button>}
        <LinkButton href="/wardrobe" look={failed ? "secondary" : "primary"}>
          See your clothes
        </LinkButton>
      </div>
    </div>
  );
}

function Detail({ garment }: { garment: Garment }) {
  const app = useApp();
  const router = useRouter();
  const queue = useQueue();
  const state = useDraft(garment);
  const model = useModel(garment);
  const solid = useSolid(garment);
  const [flat, setFlat] = useState(false);
  // The paid model, where there is one, knows more about the sides than the one made here.
  const solidUrl = model.url ?? solid.url;
  const [notes, setNotes] = useState<string | null>(null);
  const [open, setOpen] = useState<AttributeField | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const notesId = useId();

  const notesNow = notes ?? garment.notes ?? "";
  const notesChanged = notesNow.trim() !== (garment.notes ?? "");
  const dirty = state.changed || notesChanged;
  const queued = queue.items.find((item) => item.garmentId === garment.id);
  const tagging = queued?.stage === "tagging" || queued?.stage === "waiting" || garment.processing_status === "processing";
  const failed = garment.processing_status === "failed" && !tagging;
  const unfinished = garment.processing_status === "needs_review" || garment.processing_status === "failed";

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function send(patch: GarmentPatch, done: string): Promise<boolean> {
    setError(null);
    try {
      app.put(await api.updateGarment(garment.id, patch));
      app.say(done);
      return true;
    } catch (cause) {
      setError(failureCopy(cause));
      if (toFailure(cause).code === "not_found") void app.load();
      return false;
    }
  }

  async function save() {
    if (garment.processing_status === "ready" && state.missing[0]) {
      setError(state.missing[0] === "name" ? "Give it a name before saving." : "Choose a category before saving.");
      setOpen(state.missing[0]);
      return;
    }
    setSaving(true);
    const patch: GarmentPatch = { ...state.patch, ...(notesChanged ? { notes: notesNow.trim() || null } : null) };
    // With a name and a category there is nothing left to ask, so correcting an item here also finishes its review.
    if (unfinished && state.changed && state.missing.length === 0) patch.confirm = true;
    if (await send(patch, "Saved")) {
      state.reset();
      setNotes(null);
      setOpen(null);
    }
    setSaving(false);
  }

  function tagAgain() {
    if (dirty) return setError("Save or undo your changes first, then tag again.");
    setError(null);
    app.engine.tagAgain(garment);
  }

  return (
    <div className={`${LAYOUT} ${dirty ? "pb-36" : "pb-16"} lg:pb-0`}>
      <div className="lg:sticky lg:top-6 lg:self-start">
        <BackLink />
        {solidUrl && !flat ? (
          <ModelViewer
            key={solidUrl}
            url={solidUrl}
            label={garmentName(garment)}
            className={STAGE}
            placeholder={<PhotoStage garment={garment} className="size-full" />}
          />
        ) : (
          <div className={`relative ${STAGE}`}>
            <PhotoStage garment={garment} className="size-full" />
            {!solidUrl && solid.state === "making" && (
              <StageNote>
                <Spinner /> Making 3D
              </StageNote>
            )}
          </div>
        )}
        {solidUrl && (
          <>
            <Button look="secondary" className="mt-3 w-full" onClick={() => setFlat(!flat)}>
              {flat ? <CubeIcon /> : <PhotosIcon />}
              {flat ? "Show in 3D" : "Show photo"}
            </Button>
            {!flat && (
              <p className="mt-2 text-sm text-muted">
                {garment.back_url && !model.url
                  ? "Drag to turn. The depth is estimated."
                  : "Drag to turn. The depth and back are estimated."}
              </p>
            )}
          </>
        )}
        {!solidUrl && solid.state === "failed" && (
          <p className="mt-2 text-sm text-muted">No 3D for this one. A photo on a plain background works best.</p>
        )}
      </div>

      <div className="mt-5 lg:mt-12 lg:pb-10">
        <h1 className="type-wide text-2xl sm:text-[1.75rem]">{garmentName(garment)}</h1>

        <div className="mt-4 space-y-2 empty:hidden">
          {tagging && (
            <Notice live="status" title={queued?.stage === "waiting" ? "Waiting to be tagged" : "Tagging"}>
              {queue.pause?.reason === "daily_limit"
                ? "That is all the tagging for today. This item will be tagged when you open the app tomorrow."
                : "The details below fill in by themselves. Anything you corrected stays as it is."}
            </Notice>
          )}
          {failed && (
            <Notice
              tone="alarm"
              title="This photo could not be tagged"
              action={
                <Button look="secondary" onClick={tagAgain}>
                  Tag again
                </Button>
              }
            >
              {queued?.error ?? garment.processing_error ?? "Try again, or delete it and take a clearer photo."}
            </Notice>
          )}
          {garment.processing_status === "needs_review" && !tagging && (
            <Notice
              tone="chalk"
              title="Not reviewed yet"
              action={
                <LinkButton href="/wardrobe/review" look="secondary" className="min-h-11">
                  Review
                </LinkButton>
              }
            >
              Some details may be wrong.
            </Notice>
          )}
        </div>

        {(model.state === "none" || model.state === "making" || model.state === "failed") && (
          <div className="mt-4 space-y-2">
            {model.state === "none" && (
              <Notice
                title="Get a more exact 3D model"
                action={
                  <Button look="secondary" busy={model.starting} onClick={model.start}>
                    <CubeIcon />
                    Make 3D model
                  </Button>
                }
              >
                Sends this photo to fal.ai and uses about $0.30 of its credit. Sides the photo does not show are guessed.
              </Notice>
            )}
            {model.state === "making" && (
              <Notice live="status" title="Making the more exact 3D model">
                This takes a minute or two. You can leave this page.
              </Notice>
            )}
            {model.state === "failed" && <Notice title="No more exact 3D model">The 3D service could not make one from this photo.</Notice>}
            {model.error && (
              <p role="alert" className="font-medium text-alarm">
                {model.error}
              </p>
            )}
          </div>
        )}

        <AvailabilityPicker garment={garment} onPick={(availability) => send({ availability }, AVAILABILITY_LABELS[availability])} />

        <PicturesFor3d garment={garment} />

        <section className="mt-7">
          <h2 className="mb-2 font-semibold">Details</h2>
          <AttributeRows garment={garment} state={state} fields={ATTRIBUTE_FIELDS} open={open} onOpenChange={setOpen} />
        </section>

        <div className="mt-7">
          <label htmlFor={notesId} className="mb-2 block font-semibold">
            Notes
          </label>
          <textarea
            id={notesId}
            rows={3}
            maxLength={1000}
            value={notesNow}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Repairs, sizing, where it came from"
            className="block w-full rounded-md border border-control bg-raised px-3.5 py-3 text-base placeholder:text-muted"
          />
        </div>

        <div className="mt-5 -ml-3 flex flex-wrap gap-1">
          <Button look="quiet" onClick={tagAgain} disabled={tagging}>
            {tagging ? <Spinner /> : <RedoIcon />}
            Tag again
          </Button>
          <Button look="quietDanger" onClick={() => setDeleting(true)}>
            <TrashIcon />
            Delete
          </Button>
        </div>

        {error && !dirty && (
          <p role="alert" className="mt-3 font-medium text-alarm">
            {error}
          </p>
        )}
        {dirty && (
          <div className="pb-safe fixed inset-x-0 bottom-0 z-10 border-t border-line bg-page px-4 pt-3 sm:px-6 lg:sticky lg:mt-4 lg:px-0">
            {error && (
              <p role="alert" className="mb-2.5 font-medium text-alarm">
                {error}
              </p>
            )}
            <div className="flex gap-3">
              <Button
                look="secondary"
                onClick={() => {
                  state.reset();
                  setNotes(null);
                  setError(null);
                }}
              >
                Undo
              </Button>
              <Button className="flex-1" busy={saving} onClick={save}>
                Save changes
              </Button>
            </div>
          </div>
        )}
      </div>

      <DeleteDialog
        garment={garment}
        open={deleting}
        onClose={() => setDeleting(false)}
        onDeleted={() => router.replace("/wardrobe")}
      />
    </div>
  );
}

function AvailabilityPicker({
  garment,
  onPick,
}: {
  garment: Garment;
  onPick: (availability: Availability) => Promise<boolean>;
}) {
  const name = useId();
  const [pending, setPending] = useState<Availability | null>(null);
  const shown = pending ?? garment.availability;

  async function pick(availability: Availability) {
    setPending(availability);
    await onPick(availability);
    setPending(null);
  }

  return (
    <fieldset className="mt-5">
      <legend className="sr-only">Availability</legend>
      <div className="grid grid-cols-3 rounded-md bg-line/50 p-1">
        {AVAILABILITIES.map((availability) => (
          <label
            key={availability}
            className="flex min-h-11 cursor-pointer items-center justify-center rounded-[5px] px-1 text-center text-[0.9375rem] leading-tight text-muted has-checked:bg-raised has-checked:font-semibold has-checked:text-ink has-checked:shadow-sm dark:has-checked:bg-control/60 has-focus-visible:outline-2 has-focus-visible:outline-chalk"
          >
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={shown === availability}
              onChange={() => void pick(availability)}
            />
            {AVAILABILITY_LABELS[availability]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
