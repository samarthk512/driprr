"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Garment } from "@/lib/domain/garment";
import type { Outfit, Slot } from "@/lib/domain/outfit";
import { api, type SwapChoices } from "@/lib/ui/api";
import { failureCopy } from "@/lib/ui/failures";
import { garmentName } from "@/lib/ui/labels";
import { SLOT_LABELS } from "@/lib/ui/outfit-text";
import { useApp, useOutfits } from "./app-provider";
import { Button, LinkButton } from "./button";
import { Dialog } from "./dialog";
import { GarmentImage } from "./garment-image";
import { Spinner } from "./icons";

const GRID = "grid grid-cols-2 gap-x-2.5 gap-y-5 min-[30rem]:grid-cols-3 sm:grid-cols-2";

/** Other garments for one place in the outfit, best first, with the rest of the outfit unchanged. */
export function SwapSheet({
  outfit,
  slot,
  day,
  onClose,
}: {
  outfit: Outfit;
  /** Null while the sheet is closed. */
  slot: Slot | null;
  day: string;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={slot !== null}
      onClose={onClose}
      title={slot ? `Swap the ${SLOT_LABELS[slot].toLowerCase()}` : ""}
      placement="side"
    >
      {slot && <Choices key={`${outfit.id} ${slot}`} outfit={outfit} slot={slot} day={day} onClose={onClose} />}
    </Dialog>
  );
}

function Choices({ outfit, slot, day, onClose }: { outfit: Outfit; slot: Slot; day: string; onClose: () => void }) {
  const app = useApp();
  const { problem } = useOutfits();
  const [choices, setChoices] = useState<SwapChoices | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [picking, setPicking] = useState<string | "none" | null>(null);
  const current = outfit.items.find((item) => item.slot === slot)?.garment;

  useEffect(() => {
    let live = true;
    api.listSwaps(outfit.id, slot, day).then(
      (found) => live && setChoices(found),
      (cause: unknown) => live && setError(failureCopy(cause)),
    );
    return () => {
      live = false;
    };
  }, [outfit.id, slot, day, attempt]);

  async function pick(garment: Garment | null) {
    if (picking) return;
    setPicking(garment?.id ?? "none");
    if (await app.outfits.swap(outfit, slot, garment?.id ?? null)) onClose();
    else setPicking(null);
  }

  return (
    <>
      {current && (
        <div className="flex items-center gap-3.5">
          <GarmentImage garment={current} size="thumb" decorative className="h-16 w-13 shrink-0 rounded-sm" />
          <div className="min-w-0 flex-1">
            <p className="text-sm text-muted">Now</p>
            <Link
              href={`/wardrobe/${current.id}`}
              className="-my-2 inline-flex min-h-11 items-center font-medium underline-offset-4 hover:underline"
            >
              {garmentName(current)}
            </Link>
          </div>
          {choices?.removable && (
            <Button look="secondary" className="min-h-11 px-4" busy={picking === "none"} onClick={() => pick(null)}>
              Leave it off
            </Button>
          )}
        </div>
      )}
      {picking === null && problem && (
        <p role="alert" className="mt-4 font-medium text-alarm">
          {problem}
        </p>
      )}

      {error ? (
        <div className="mt-6">
          <p role="alert">{error}</p>
          <Button
            look="secondary"
            className="mt-4"
            onClick={() => {
              setError(null);
              setAttempt(attempt + 1);
            }}
          >
            Try again
          </Button>
        </div>
      ) : !choices ? (
        <div className={`mt-5 ${GRID}`} aria-busy>
          <p role="status" className="sr-only">
            Looking for other pieces
          </p>
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} aria-hidden className="aspect-[4/5] animate-pulse rounded-sm bg-line/60" />
          ))}
        </div>
      ) : choices.options.length === 0 ? (
        <div className="mt-6">
          <p>Nothing else in your wardrobe fits here right now.</p>
          <LinkButton href="/wardrobe/add" look="secondary" className="mt-4">
            Add photos
          </LinkButton>
        </div>
      ) : (
        <ul className={`mt-5 ${GRID}`}>
          {choices.options.map(({ garment, compromises }) => (
            <li key={garment.id}>
              <button
                type="button"
                aria-disabled={picking !== null || undefined}
                onClick={() => pick(garment)}
                className="block w-full rounded-sm text-left focus-visible:outline-offset-4"
              >
                <span className="relative block">
                  <GarmentImage
                    garment={garment}
                    eager
                    decorative
                    className={`aspect-[4/5] rounded-sm ${picking && picking !== garment.id ? "opacity-50" : ""}`}
                  />
                  {picking === garment.id && (
                    <span className="absolute inset-0 flex items-center justify-center text-ground-ink">
                      <Spinner className="size-7" />
                    </span>
                  )}
                </span>
                <span className="mt-2 line-clamp-2 text-[0.9375rem] leading-snug font-medium">{garmentName(garment)}</span>
                {compromises.map(({ rule, text }) => (
                  <span key={rule} className="mt-0.5 block text-sm text-muted">
                    {text}
                  </span>
                ))}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
