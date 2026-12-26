"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import type { Outfit } from "@/lib/domain/outfit";
import { failureCopy } from "@/lib/ui/failures";
import { garmentName } from "@/lib/ui/labels";
import {
  awayText, dayInSentence, dayLabel, deletedText, localDay, occasionLabel, outfitTitle, SLOT_LABELS, wornText,
} from "@/lib/ui/outfit-text";
import { useApp, useOutfits } from "./app-provider";
import { BackLink } from "./back-link";
import { Button } from "./button";
import { Dialog } from "./dialog";
import { BookmarkIcon, CheckIcon, ChevronRightIcon, PencilIcon } from "./icons";
import { Notice } from "./notice";
import { OutfitStage, OutfitStageSkeleton } from "./outfit-stage";

const LAYOUT = "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:gap-12";
const STAGE = "mt-1 h-[52svh] min-h-80 lg:h-[calc(100dvh-10rem)]";

export function OutfitDetailSkeleton() {
  return (
    <div className={LAYOUT} aria-busy>
      <p role="status" className="sr-only">
        Loading this outfit
      </p>
      <div>
        <div className="h-11" />
        <OutfitStageSkeleton className={STAGE} />
      </div>
      <div aria-hidden className="mt-5 animate-pulse lg:mt-12">
        <div className="h-8 w-2/3 rounded-sm bg-line/60" />
      </div>
    </div>
  );
}

/** There is no request for one outfit, so it is looked up among the saved and worn ones. */
export function OutfitDetail({ id }: { id: string }) {
  const app = useApp();
  const state = useOutfits();
  const { saved, worn } = state;
  const outfit = state.byId[id];
  const known = outfit !== undefined;

  useEffect(() => {
    app.outfits.clearProblem();
  }, [app]);
  useEffect(() => {
    if (known) return;
    void app.outfits.loadList("saved");
    void app.outfits.loadList("worn");
  }, [app, known]);

  if (outfit) return <Detail outfit={outfit} />;
  const failed = saved.status === "error" ? saved : worn.status === "error" ? worn : null;
  if (!failed && (saved.status !== "ready" || worn.status !== "ready")) return <OutfitDetailSkeleton />;
  return (
    <div className="mx-auto max-w-md py-16">
      <h1 className="type-wide text-2xl">{failed ? "This outfit did not load" : "This outfit is no longer here"}</h1>
      <p role={failed ? "alert" : undefined} className="mt-3 text-muted">
        {failed ? failureCopy(failed.error) : "It is neither saved nor worn, so it was not kept in this list."}
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        {failed && (
          <Button
            onClick={() => {
              void app.outfits.loadList("saved");
              void app.outfits.loadList("worn");
            }}
          >
            Try again
          </Button>
        )}
      </div>
      <div className="mt-4">
        <BackLink href="/outfits">Your outfits</BackLink>
      </div>
    </div>
  );
}

function Detail({ outfit }: { outfit: Outfit }) {
  const app = useApp();
  const { problem } = useOutfits();
  const [renaming, setRenaming] = useState(false);
  const today = localDay(new Date());
  const wornToday = outfit.worn_days.includes(today);
  const deleted = deletedText(outfit);
  const away = awayText(outfit);
  const worn = wornText(outfit.worn_days, today);

  return (
    <div className={`${LAYOUT} pb-16 lg:pb-0`}>
      <div className="lg:sticky lg:top-6 lg:self-start">
        <BackLink href="/outfits">Your outfits</BackLink>
        <OutfitStage items={outfit.items} className={STAGE} />
      </div>

      <div className="mt-5 lg:mt-12 lg:pb-10">
        {renaming ? (
          <NameForm outfit={outfit} onDone={() => setRenaming(false)} />
        ) : (
          <h1 className={`type-wide ${outfit.name ? "text-2xl sm:text-[1.75rem]" : "text-xl sm:text-2xl"}`}>{outfitTitle(outfit)}</h1>
        )}
        <p className="mt-2 text-muted">
          {occasionLabel(outfit.occasion)}
          {worn && `. ${worn}.`}
        </p>

        {(deleted || away) && (
          <div className="mt-4 space-y-2">
            {deleted && <Notice title={deleted}>{outfit.items.length > 0 ? "The rest of the outfit is still here." : undefined}</Notice>}
            {away && <Notice>{away}</Notice>}
          </div>
        )}
        {problem && (
          <div className="mt-4">
            <Notice tone="alarm" live="alert">
              {problem}
            </Notice>
          </div>
        )}

        <div className="mt-5 flex flex-wrap gap-3">
          {wornToday ? (
            <>
              <p className="flex min-h-12 items-center gap-2 font-semibold">
                <CheckIcon className="size-5 text-chalk" />
                Wearing this today
              </p>
              <Button look="secondary" onClick={() => void app.outfits.unwear(outfit)}>
                Undo
              </Button>
            </>
          ) : (
            // Without a top, bottoms or shoes it is no longer an outfit to put on.
            !deleted && (
              <Button className="flex-1 sm:flex-none" onClick={() => void app.outfits.wearToday(outfit)}>
                {outfit.worn_days.length > 0 ? "Wear it again today" : "Wear it today"}
              </Button>
            )
          )}
        </div>
        <div className="mt-2 -ml-3 flex flex-wrap gap-1">
          <Button look="quiet" aria-pressed={outfit.saved} onClick={() => void app.outfits.setSaved(outfit, !outfit.saved)}>
            <BookmarkIcon on={outfit.saved} className={`size-5 ${outfit.saved ? "text-chalk" : ""}`} />
            {outfit.saved ? "Saved" : "Save"}
          </Button>
          {!renaming && outfit.saved && (
            <Button look="quiet" onClick={() => setRenaming(true)}>
              <PencilIcon />
              {outfit.name ? "Rename" : "Give it a name"}
            </Button>
          )}
        </div>

        {outfit.items.length > 0 && (
          <section className="mt-6">
            <h2 className="font-semibold">In this outfit</h2>
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {outfit.items.map(({ slot, garment }) => (
                <li key={slot}>
                  <Link href={`/wardrobe/${garment.id}`} className="flex min-h-13 items-center gap-3 py-2 hover:bg-line/30">
                    <span className="w-28 shrink-0 text-[0.9375rem] text-muted">{SLOT_LABELS[slot]}</span>
                    <span className="min-w-0 flex-1 font-medium">{garmentName(garment)}</span>
                    <ChevronRightIcon className="size-5 text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        <PastDays outfit={outfit} today={today} />
      </div>
    </div>
  );
}

/** Earlier days, so that one marked by mistake can be taken off. It cannot be put back, so it asks first. */
function PastDays({ outfit, today }: { outfit: Outfit; today: string }) {
  const app = useApp();
  const { problem } = useOutfits();
  const [day, setDay] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const days = outfit.worn_days.filter((worn) => worn !== today).sort((a, b) => b.localeCompare(a));
  const close = () => setAsking(false);

  async function remove() {
    if (!day) return;
    setBusy(true);
    const ok = await app.outfits.unwear(outfit, day);
    setBusy(false);
    if (ok) close();
  }

  return (
    <>
      {days.length > 0 && (
        <section className="mt-6">
          <h2 className="font-semibold">Days you wore it</h2>
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {days.map((worn) => (
              <li key={worn} className="flex min-h-13 items-center justify-between gap-3">
                <span>{dayLabel(worn, today)}</span>
                <Button
                  look="quiet"
                  aria-label={`Remove ${dayInSentence(worn, today)}`}
                  className="-mr-3"
                  onClick={() => {
                    app.outfits.clearProblem();
                    setDay(worn);
                    setAsking(true);
                  }}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Dialog
        open={asking}
        onClose={close}
        title={day ? `Remove ${dayInSentence(day, today)}?` : "Remove this day?"}
        footer={
          <>
            <Button look="secondary" className="flex-1" onClick={close}>
              Keep it
            </Button>
            <Button look="danger" className="flex-1" busy={busy} onClick={remove}>
              Remove
            </Button>
          </>
        }
      >
        <p>This outfit will no longer count as worn that day. You cannot add the day back later.</p>
        {problem && (
          <div className="mt-4">
            <Notice tone="alarm" live="alert">
              {problem}
            </Notice>
          </div>
        )}
      </Dialog>
    </>
  );
}

function NameForm({ outfit, onDone }: { outfit: Outfit; onDone: () => void }) {
  const app = useApp();
  const id = useId();
  const [name, setName] = useState(outfit.name ?? "");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    const ok = await app.outfits.rename(outfit, name.trim() || null);
    setBusy(false);
    if (!ok) return;
    app.say("Saved");
    onDone();
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void save();
      }}
    >
      <label htmlFor={id} className="mb-1.5 block font-semibold">
        Name
      </label>
      <input
        id={id}
        autoFocus
        maxLength={80}
        autoComplete="off"
        value={name}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => event.key === "Escape" && onDone()}
        placeholder="For example Friday office"
        className="h-12 w-full rounded-md border border-control bg-raised px-3.5 text-base placeholder:text-muted"
      />
      <div className="mt-3 flex gap-3">
        <Button look="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" busy={busy}>
          Save name
        </Button>
      </div>
    </form>
  );
}
