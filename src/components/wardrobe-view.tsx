"use client";

import Link from "next/link";
import { useDeferredValue, useMemo, useState } from "react";
import type { Garment } from "@/lib/domain/garment";
import { failureCopy } from "@/lib/ui/failures";
import { activeFacetCount, applyFilters, categoryCounts, isFiltering, NO_FILTERS } from "@/lib/ui/filter";
import { toReview } from "@/lib/ui/garment-list";
import { countOf } from "@/lib/ui/labels";
import { useApp, useFilters, useQueue, useWardrobe } from "./app-provider";
import { Button, IconButton, LinkButton } from "./button";
import { CategoryRail } from "./category-rail";
import { FilterSheet } from "./filter-sheet";
import { GarmentImage } from "./garment-image";
import { GarmentTile } from "./garment-tile";
import { HangerRail } from "./hanger-rail";
import { ChevronRightIcon, CloseIcon, FilterIcon, PlusIcon, SearchIcon } from "./icons";
import { QueueStrip } from "./queue-strip";

const GRID = "grid grid-cols-2 gap-x-2.5 gap-y-6 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-8 lg:grid-cols-4 xl:grid-cols-5";

export function WardrobeView() {
  const { status, garments, error } = useWardrobe();
  const app = useApp();

  if (status === "loading") return <LoadingGrid />;
  if (status === "error") {
    return (
      <div className="max-w-md py-16">
        <h1 className="type-wide text-2xl">Your wardrobe did not load</h1>
        <p role="alert" className="mt-3 text-muted">
          {failureCopy(error)}
        </p>
        <Button className="mt-6" onClick={() => void app.load()}>
          Try again
        </Button>
      </div>
    );
  }
  if (garments.length === 0) return <EmptyWardrobe />;
  return <Wardrobe garments={garments} />;
}

function Wardrobe({ garments }: { garments: readonly Garment[] }) {
  const app = useApp();
  const filters = useFilters();
  const queue = useQueue();
  const [sheetOpen, setSheetOpen] = useState(false);

  // Typing stays quick while a large grid catches up.
  const applied = useDeferredValue(filters);
  const shown = useMemo(() => applyFilters(garments, applied), [garments, applied]);
  const counts = useMemo(() => categoryCounts(garments, applied), [garments, applied]);
  const queued = useMemo(() => new Map(queue.items.map((item) => [item.garmentId, item])), [queue.items]);
  const review = useMemo(() => toReview(garments), [garments]);
  const facetCount = activeFacetCount(filters);

  return (
    <>
      <h1 className="sr-only">Your clothes</h1>
      <CategoryRail value={filters.category} counts={counts} onChange={(category) => app.setFilters({ category })} />

      <div className="mt-3 flex gap-2 sm:mt-4 sm:max-w-xl">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute top-3.5 left-3.5 size-5 text-muted" />
          <input
            type="search"
            enterKeyHint="search"
            value={filters.query}
            onChange={(event) => app.setFilters({ query: event.target.value })}
            aria-label="Search your clothes"
            placeholder="Search name, colour or style"
            className="h-12 w-full rounded-md border border-control/70 bg-raised pr-11 pl-11 text-base placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
          />
          {filters.query && (
            <IconButton label="Clear search" onClick={() => app.setFilters({ query: "" })} className="absolute top-0.5 right-0.5">
              <CloseIcon className="size-4" />
            </IconButton>
          )}
        </div>
        <Button look="secondary" onClick={() => setSheetOpen(true)} className="relative w-12 px-0 sm:w-auto sm:px-4">
          <FilterIcon />
          <span className="sr-only sm:not-sr-only">Filter and sort</span>
          {facetCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-chalk text-xs text-page sm:static">
              {facetCount}
              <span className="sr-only"> filters on</span>
            </span>
          )}
        </Button>
      </div>

      <div className="mt-4 flex flex-col gap-2 empty:hidden sm:max-w-xl">
        {review.length > 0 && <ReviewLink garments={review} />}
        <QueueStrip />
      </div>

      <p role="status" className="sr-only">
        {countOf(shown.length, "item")} shown
      </p>

      {shown.length > 0 ? (
        <ul className={`${GRID} mt-5 pb-32 sm:pb-20`}>
          {shown.map((garment, index) => (
            <li key={garment.id}>
              <GarmentTile garment={garment} queued={queued.get(garment.id)} eager={index < 6} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="max-w-md py-14">
          <h2 className="type-wide text-xl">{isFiltering(filters) ? "Nothing matches" : "Everything is archived"}</h2>
          <p className="mt-2 text-muted">
            {isFiltering(filters)
              ? "Try fewer filters or another word. Archived items only show when you filter for them."
              : "Archived items are hidden here. Use the filter to see them."}
          </p>
          <Button
            look="secondary"
            className="mt-5"
            onClick={() =>
              app.setFilters(isFiltering(filters) ? { ...NO_FILTERS, sort: filters.sort } : { availability: ["archived"] })
            }
          >
            {isFiltering(filters) ? "Clear search and filters" : "Show archived"}
          </Button>
        </div>
      )}

      <AddBar />
      <FilterSheet open={sheetOpen} onClose={() => setSheetOpen(false)} garments={garments} filters={filters} shown={shown.length} />
    </>
  );
}

function ReviewLink({ garments }: { garments: readonly Garment[] }) {
  return (
    <Link
      href="/wardrobe/review"
      className="group flex items-center gap-3 rounded-md bg-chalk-wash py-2 pr-3 pl-2 hover:ring-1 hover:ring-chalk"
    >
      <span className="flex -space-x-5">
        {garments.slice(0, 3).map((garment) => (
          <GarmentImage
            key={garment.id}
            garment={garment}
            size="thumb"
            decorative
            className="h-13 w-10 rounded-sm ring-2 ring-chalk-wash"
          />
        ))}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-chalk">{garments.length} to review</span>
        <span className="block text-sm">Check the details we filled in</span>
      </span>
      <ChevronRightIcon className="size-5 text-chalk transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

/** On phones the main action sits under the thumb. Larger screens have it in the header. */
function AddBar() {
  return (
    <div className="pb-safe fixed inset-x-0 bottom-0 z-10 bg-linear-to-t from-page from-60% to-transparent px-4 pt-8 sm:hidden">
      <LinkButton href="/wardrobe/add" className="w-full shadow-lg">
        <PlusIcon />
        Add photos
      </LinkButton>
    </div>
  );
}

function EmptyWardrobe() {
  return (
    <div className="pb-16">
      <div className="-mx-4 overflow-hidden text-control sm:-mx-6 lg:-mx-10">
        <HangerRail className="mt-6 max-h-64 lg:mt-10" />
      </div>
      <div className="mx-auto mt-6 max-w-md sm:mt-12">
        <h1 className="type-wide text-[2rem]">Hang something up</h1>
        <p className="mt-3 text-muted">
          Photograph one item per picture, laid flat or on a hanger. Colour, type and style are filled in for you, and you
          correct anything that is wrong.
        </p>
        <LinkButton href="/wardrobe/add" className="mt-7 w-full sm:w-auto">
          <PlusIcon />
          Add photos
        </LinkButton>
      </div>
      <div className="mx-auto mt-6 max-w-md empty:hidden">
        <QueueStrip />
      </div>
    </div>
  );
}

function LoadingGrid() {
  return (
    <div aria-busy>
      <p role="status" className="sr-only">
        Loading your wardrobe
      </p>
      <div aria-hidden className="animate-pulse">
        <div className="h-12 w-56 rounded-sm bg-line/60" />
        <div className="mt-3 h-12 rounded-md bg-line/60 sm:mt-4 sm:max-w-xl" />
        <div className={`${GRID} mt-5`}>
          {Array.from({ length: 10 }, (_, index) => (
            <div key={index}>
              <div className="aspect-[4/5] rounded-sm bg-line/60" />
              <div className="mt-2 h-4 w-3/4 rounded-sm bg-line/60" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
