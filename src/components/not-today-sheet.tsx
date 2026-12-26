"use client";

import { useState } from "react";
import type { Outfit } from "@/lib/domain/outfit";
import { garmentName } from "@/lib/ui/labels";
import { REASONS } from "@/lib/ui/outfit-text";
import { useApp, useOutfits } from "./app-provider";
import { Button } from "./button";
import { Dialog } from "./dialog";
import { GarmentImage } from "./garment-image";
import { ChevronRightIcon, Spinner } from "./icons";

const ROW = "flex min-h-13 w-full items-center gap-3 rounded-sm py-2 text-left font-medium hover:bg-line/40";

/** Turning an outfit down, with a reason or without one. */
export function NotTodaySheet({ outfit, open, onClose }: { outfit: Outfit; open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Not today">
      <Reasons outfit={outfit} onClose={onClose} />
    </Dialog>
  );
}

function Reasons({ outfit, onClose }: { outfit: Outfit; onClose: () => void }) {
  const app = useApp();
  const { problem } = useOutfits();
  const [sending, setSending] = useState<string | null>(null);
  const [whichPiece, setWhichPiece] = useState(false);

  async function send(key: string, run: () => Promise<boolean>) {
    if (sending) return;
    setSending(key);
    if (await run()) onClose();
    else setSending(null);
  }

  // The button that was pressed is gone, so the heading takes the focus.
  const headingRef = (heading: HTMLElement | null) => heading?.focus();
  const mark = (key: string) => (sending === key ? <Spinner /> : null);

  if (whichPiece) {
    return (
      <>
        <h3 ref={headingRef} tabIndex={-1} className="text-muted outline-none">
          Which one?
        </h3>
        <ul className="mt-1 divide-y divide-line">
          {outfit.items.map(({ slot, garment }) => (
            <li key={slot}>
              <button
                type="button"
                className={ROW}
                aria-disabled={sending !== null || undefined}
                onClick={() => send(garment.id, () => app.outfits.turnDown(outfit, "not_this_item", garment.id))}
              >
                <GarmentImage garment={garment} size="thumb" decorative className="h-14 w-11 shrink-0 rounded-sm" />
                <span className="flex-1">{garmentName(garment)}</span>
                {mark(garment.id)}
              </button>
            </li>
          ))}
        </ul>
        {problem && !sending && (
          <p role="alert" className="mt-3 font-medium text-alarm">
            {problem}
          </p>
        )}
        <Button look="quiet" className="mt-2 -ml-3" onClick={() => setWhichPiece(false)}>
          Back
        </Button>
      </>
    );
  }

  return (
    <>
      <Button
        look="secondary"
        className="mt-1 w-full"
        onClick={() => {
          onClose();
          void app.outfits.somethingElse();
        }}
      >
        Just show me something else
      </Button>
      <h3 className="mt-5 text-muted">Or say why. It counts a little next time.</h3>
      <ul className="mt-1 divide-y divide-line">
        {REASONS.map(({ type, label }) => (
          <li key={type}>
            <button
              type="button"
              className={ROW}
              aria-disabled={sending !== null || undefined}
              onClick={() =>
                type === "not_this_item" ? !sending && setWhichPiece(true) : send(type, () => app.outfits.turnDown(outfit, type))
              }
            >
              <span className="flex-1">{label}</span>
              {type === "not_this_item" ? <ChevronRightIcon className="size-5 text-muted" /> : mark(type)}
            </button>
          </li>
        ))}
      </ul>
      {problem && !sending && (
        <p role="alert" className="mt-3 font-medium text-alarm">
          {problem}
        </p>
      )}
    </>
  );
}
