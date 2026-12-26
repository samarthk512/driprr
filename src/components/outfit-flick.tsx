"use client";

import { useEffect, useRef } from "react";
import type { Outfit, Slot } from "@/lib/domain/outfit";
import { OutfitStage } from "./outfit-stage";

const SETTLED_MS = 90;
const GAP = 8;

/** The outfits side by side, one filling the view. A swipe moves on, and so do the buttons elsewhere on the page. */
export function OutfitFlick({
  outfits,
  index,
  onShow,
  onPick,
  className = "",
}: {
  outfits: readonly Outfit[];
  index: number;
  onShow: (id: string) => void;
  onPick: (slot: Slot) => void;
  className?: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const settling = useRef<ReturnType<typeof setTimeout>>(undefined);
  const plan = outfits.map((outfit) => outfit.id).join();
  const planShown = useRef("");
  const at = (element: HTMLElement) => Math.round(element.scrollLeft / (element.clientWidth + GAP));

  useEffect(() => {
    const element = track.current;
    if (!element) return;
    const left = index * (element.clientWidth + GAP);
    // Other outfits than before start in place. Among the same ones it glides.
    const behavior = planShown.current === plan ? "smooth" : "instant";
    planShown.current = plan;
    if (Math.abs(element.scrollLeft - left) > 1) element.scrollTo({ left, behavior });
  }, [index, plan]);

  useEffect(() => {
    const element = track.current;
    if (!element) return;
    let width = element.clientWidth;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === width || element.clientWidth === 0) return;
      const shown = Math.round(element.scrollLeft / (width + GAP));
      width = element.clientWidth;
      element.scrollTo({ left: shown * (width + GAP), behavior: "instant" });
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      clearTimeout(settling.current);
    };
  }, []);

  return (
    <div
      ref={track}
      onScroll={(event) => {
        const element = event.currentTarget;
        clearTimeout(settling.current);
        settling.current = setTimeout(() => {
          const outfit = outfits[at(element)];
          if (outfit && at(element) !== index) onShow(outfit.id);
        }, SETTLED_MS);
      }}
      className={`no-scrollbar flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain rounded-md ${className}`}
    >
      {outfits.map((outfit, position) => (
        // A changed piece keeps its place, so the position and not the outfit is what stays the same.
        <div key={position} inert={position !== index} className="h-full w-full shrink-0 snap-center">
          <OutfitStage items={outfit.items} onPick={onPick} className="size-full" />
        </div>
      ))}
    </div>
  );
}
