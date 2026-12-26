"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Outfit } from "@/lib/domain/outfit";
import type { OutfitView } from "@/lib/ui/api";
import { failureCopy } from "@/lib/ui/failures";
import { listed } from "@/lib/ui/outfit-engine";
import { dayLabel, deletedText, localDay, occasionLabel, outfitInWords, outfitTitle, wornByDay } from "@/lib/ui/outfit-text";
import { useApp, useOutfits } from "./app-provider";
import { Button, LinkButton } from "./button";
import { HeadlineRail } from "./headline-rail";
import { ChevronRightIcon } from "./icons";
import { OutfitStage } from "./outfit-stage";

const GRID = "grid grid-cols-2 gap-x-2.5 gap-y-6 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-8 lg:grid-cols-4";
const VIEWS = [
  { value: "saved", label: "Saved" },
  { value: "worn", label: "Worn" },
] as const;

export function OutfitList() {
  const app = useApp();
  const state = useOutfits();
  const [view, setView] = useState<OutfitView>("saved");

  useEffect(() => {
    void app.outfits.loadList(view);
  }, [app, view]);

  const list = state[view];
  const outfits = listed(state, view);
  return (
    <div className="pb-28 sm:pb-16">
      <h1 className="sr-only">Your outfits</h1>
      <HeadlineRail<OutfitView> label="Which outfits" options={VIEWS} value={view} onChange={setView} />
      {list.status === "error" ? (
        <div className="max-w-md py-12">
          <h2 className="type-wide text-xl">Your outfits did not load</h2>
          <p role="alert" className="mt-2 text-muted">
            {failureCopy(list.error)}
          </p>
          <Button className="mt-5" onClick={() => void app.outfits.loadList(view)}>
            Try again
          </Button>
        </div>
      ) : list.status !== "ready" ? (
        <Loading />
      ) : outfits.length === 0 ? (
        <Empty view={view} />
      ) : view === "saved" ? (
        <Saved outfits={outfits} />
      ) : (
        <Worn outfits={outfits} />
      )}
    </div>
  );
}

function Saved({ outfits }: { outfits: Outfit[] }) {
  return (
    <ul className={`${GRID} mt-3 sm:mt-5`}>
      {outfits.map((outfit) => {
        const deleted = deletedText(outfit);
        return (
          <li key={outfit.id}>
            <Link href={`/outfits/${outfit.id}`} className="block rounded-sm focus-visible:outline-offset-4">
              <span aria-hidden className="block">
                <OutfitStage items={outfit.items} size="card" className="aspect-[4/5]" />
              </span>
              <span className="mt-2 line-clamp-2 text-[0.9375rem] leading-snug font-medium">{outfitTitle(outfit)}</span>
              <span className="mt-0.5 block text-sm text-muted">{occasionLabel(outfit.occasion)}</span>
              {deleted && <span className="mt-0.5 block text-sm">{deleted}</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** A diary: the days lead, the pictures follow. */
function Worn({ outfits }: { outfits: Outfit[] }) {
  const today = localDay(new Date());
  return (
    <div className="mt-3 max-w-2xl sm:mt-5">
      {wornByDay(outfits).map(({ day, outfits: worn }) => (
        <section key={day} className="mt-7 first:mt-0">
          <h2 className="mb-2 font-semibold">{dayLabel(day, today)}</h2>
          <ul className="divide-y divide-line border-y border-line">
            {worn.map((outfit) => {
              const deleted = deletedText(outfit);
              return (
                <li key={outfit.id}>
                  <Link href={`/outfits/${outfit.id}`} className="flex items-center gap-4 py-2.5 hover:bg-line/30">
                    <span aria-hidden>
                      <OutfitStage items={outfit.items} size="card" className="h-30 w-24" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-3 leading-snug font-medium">{outfitTitle(outfit)}</span>
                      {outfit.name && <span className="mt-0.5 line-clamp-2 block text-sm text-muted">{outfitInWords(outfit)}</span>}
                      <span className="mt-0.5 block text-sm text-muted">{occasionLabel(outfit.occasion)}</span>
                      {deleted && <span className="mt-0.5 block text-sm">{deleted}</span>}
                    </span>
                    <ChevronRightIcon className="size-5 text-muted" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Empty({ view }: { view: OutfitView }) {
  return (
    <div className="max-w-md py-12">
      <h2 className="type-wide text-xl">{view === "saved" ? "Nothing saved yet" : "Nothing worn yet"}</h2>
      <p className="mt-2 text-muted">
        {view === "saved"
          ? "Save an outfit you like and it stays here, whether you wear it or not."
          : "When you tell us you wore an outfit, it is added to its day here."}
      </p>
      <LinkButton href="/" look="secondary" className="mt-5">
        See today&rsquo;s outfit
      </LinkButton>
    </div>
  );
}

function Loading() {
  return (
    <div aria-busy>
      <p role="status" className="sr-only">
        Loading your outfits
      </p>
      <div aria-hidden className={`${GRID} mt-3 animate-pulse sm:mt-5`}>
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index}>
            <div className="aspect-[4/5] rounded-sm bg-line/60" />
            <div className="mt-2 h-4 w-3/4 rounded-sm bg-line/60" />
          </div>
        ))}
      </div>
    </div>
  );
}
