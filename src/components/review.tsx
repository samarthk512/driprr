"use client";

import { useEffect, useRef, useState } from "react";
import type { AttributeField, Garment } from "@/lib/domain/garment";
import { api } from "@/lib/ui/api";
import { draftFrom, needsCheck, reviewOrder } from "@/lib/ui/draft";
import { failureCopy } from "@/lib/ui/failures";
import { toReview } from "@/lib/ui/garment-list";
import { countOf } from "@/lib/ui/labels";
import { useApp, useQueue, useWardrobe } from "./app-provider";
import { AttributeRows, Choices } from "./attribute-rows";
import { BackLink } from "./back-link";
import { Button, LinkButton } from "./button";
import { DeleteDialog } from "./delete-dialog";
import { RedoIcon, Spinner, TrashIcon } from "./icons";
import { Notice } from "./notice";
import { PhotoStage } from "./photo-stage";
import { QueueStrip } from "./queue-strip";
import { useDraft } from "./use-draft";

export function Review() {
  const { status, garments, error } = useWardrobe();
  const app = useApp();
  const queue = useQueue();
  const [skipped, setSkipped] = useState<readonly string[]>([]);
  const [finished, setFinished] = useState(0);

  if (status === "loading") {
    return (
      <div role="status" className="flex items-center gap-3 py-24 text-muted">
        <Spinner /> Loading
      </div>
    );
  }
  if (status === "error") {
    return (
      <div className="mx-auto max-w-md py-16">
        <h1 className="type-wide text-2xl">Your items did not load</h1>
        <p role="alert" className="mt-3 text-muted">
          {failureCopy(error)}
        </p>
        <Button className="mt-6" onClick={() => void app.load()}>
          Try again
        </Button>
      </div>
    );
  }

  // An item sent back for tagging leaves the line until its new tags arrive.
  const retagging = new Set(
    queue.items.filter((item) => item.stage === "waiting" || item.stage === "tagging").map((item) => item.garmentId),
  );
  const waiting = toReview(garments).filter((garment) => !retagging.has(garment.id));
  const line = waiting.filter((garment) => !skipped.includes(garment.id));
  const current = line[0];

  if (!current) {
    const [title, text] =
      waiting.length > 0
        ? ["That is the end for now", `You skipped ${countOf(waiting.length, "item")}. ${waiting.length === 1 ? "It stays marked until you review it." : "They stay marked until you review them."}`]
        : finished > 0
          ? ["All reviewed", `${countOf(finished, "item is", "items are")} ready in your wardrobe.`]
          : ["Nothing to review", "New photos appear here once they are tagged."];
    return (
      <div className="mx-auto max-w-md py-16">
        <h1 className="type-wide text-[1.75rem]">{title}</h1>
        <p role="status" className="mt-3 text-muted">
          {text}
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <LinkButton href="/wardrobe">See your clothes</LinkButton>
          {waiting.length > 0 && (
            <Button look="secondary" onClick={() => setSkipped([])}>
              Go back to skipped
            </Button>
          )}
        </div>
        <div className="mt-8 empty:hidden">
          <QueueStrip />
        </div>
      </div>
    );
  }

  return (
    <ReviewItem
      // A fresh tagging result is a fresh start, even for the same garment.
      key={`${current.id} ${current.ai_result?.tagged_at ?? ""}`}
      garment={current}
      remaining={line.length}
      onConfirmed={() => setFinished(finished + 1)}
      onSkip={() => setSkipped([...skipped, current.id])}
    />
  );
}

function ReviewItem({
  garment,
  remaining,
  onConfirmed,
  onSkip,
}: {
  garment: Garment;
  remaining: number;
  onConfirmed: () => void;
  onSkip: () => void;
}) {
  const app = useApp();
  const state = useDraft(garment);
  const [open, setOpen] = useState<AttributeField | null>(null);
  const [busy, setBusy] = useState<"confirm" | "tag" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const ask = useRef<HTMLDivElement>(null);

  // Each item starts at the top, announced by its name.
  useEffect(() => {
    window.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, []);

  const saved = draftFrom(garment);
  // Worked out from the saved item, so an answer does not jump out from under the thumb.
  const asked = (["category", "name"] as const).filter((field) => garment[field] === null);
  const rest = reviewOrder(garment).filter((field) => !(asked as readonly AttributeField[]).includes(field));
  const doubtful = rest.filter((field) => needsCheck(garment, saved, field));
  const sure = rest.filter((field) => !doubtful.includes(field));
  const missing = state.missing[0];

  async function confirm() {
    if (missing) {
      setError(missing === "category" ? "Choose what kind of item this is first." : "Give it a name first.");
      if (asked.includes(missing)) ask.current?.scrollIntoView({ block: "center" });
      else setOpen(missing);
      return;
    }
    setBusy("confirm");
    setError(null);
    try {
      const next = await api.updateGarment(garment.id, { ...state.patch, confirm: true });
      onConfirmed();
      app.put(next);
    } catch (cause) {
      setError(failureCopy(cause));
      setBusy(null);
    }
  }

  async function tagAgain() {
    setBusy("tag");
    setError(null);
    try {
      // Corrections already made are kept: saved fields count as the user's own and are not tagged over.
      if (state.changed) app.put(await api.updateGarment(garment.id, state.patch));
      app.engine.tagAgain(garment);
      app.say("Tagging again. It will come back for review.");
    } catch (cause) {
      setError(failureCopy(cause));
      setBusy(null);
    }
  }

  return (
    <div className="pb-40 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:gap-12 lg:pb-0">
      <div className="lg:sticky lg:top-6 lg:self-start">
        <div className="flex items-center justify-between gap-3">
          <BackLink />
          <p className="text-[0.9375rem] text-muted">{remaining === 1 ? "Last one" : `${remaining} to review`}</p>
        </div>
        <PhotoStage garment={garment} className="mt-1 h-[44svh] lg:h-[calc(100dvh-10rem)]" />
      </div>

      <div className="mt-5 lg:mt-12">
        <h1 ref={heading} tabIndex={-1} className="type-wide text-2xl outline-none sm:text-[1.75rem]">
          {state.draft.name?.trim() || "What is this?"}
        </h1>

        {garment.ai_result?.multiple_garments && (
          <div className="mt-4">
            <Notice title="More than one item in this photo">
              The details describe the most prominent one. Photograph the others separately to add them.
            </Notice>
          </div>
        )}

        {asked.length > 0 && (
          <div ref={ask} className="mt-5 space-y-5 rounded-md bg-chalk-wash p-4">
            {asked.map((field) => (
              <div key={field}>
                <h2 className="mb-2.5 font-semibold">{field === "category" ? "What kind of item is it?" : "What do you call it?"}</h2>
                <Choices field={field} state={state} onDone={() => setError(null)} />
              </div>
            ))}
          </div>
        )}

        {doubtful.length > 0 && (
          <section className="mt-6">
            <h2 className="mb-2 font-semibold text-chalk">Please check</h2>
            <AttributeRows garment={garment} state={state} fields={doubtful} open={open} onOpenChange={setOpen} showChecks />
          </section>
        )}
        {sure.length > 0 && (
          <section className="mt-6">
            <h2 className="mb-2 font-semibold">Filled in for you</h2>
            <AttributeRows garment={garment} state={state} fields={sure} open={open} onOpenChange={setOpen} showChecks />
          </section>
        )}

        <div className="mt-4 -ml-3 flex flex-wrap gap-1">
          <Button look="quiet" busy={busy === "tag"} onClick={tagAgain}>
            <RedoIcon />
            Tag again
          </Button>
          <Button look="quietDanger" onClick={() => setDeleting(true)}>
            <TrashIcon />
            Delete
          </Button>
        </div>

        <div className="pb-safe fixed inset-x-0 bottom-0 z-10 border-t border-line bg-page px-4 pt-3 sm:px-6 lg:sticky lg:mt-4 lg:px-0">
          {error && (
            <p role="alert" className="mb-2.5 font-medium text-alarm">
              {error}
            </p>
          )}
          <div className="flex gap-3">
            <Button look="secondary" onClick={onSkip}>
              Skip
            </Button>
            <Button className="flex-1" busy={busy === "confirm"} onClick={confirm}>
              Looks good
            </Button>
          </div>
        </div>
      </div>

      <DeleteDialog garment={garment} open={deleting} onClose={() => setDeleting(false)} />
    </div>
  );
}
