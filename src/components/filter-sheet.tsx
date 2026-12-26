"use client";

import type { Garment } from "@/lib/domain/garment";
import type { Availability } from "@/lib/domain/taxonomy";
import { activeFacetCount, facetOptions, FACETS, NO_FILTERS, toggle, type Facet, type WardrobeFilters } from "@/lib/ui/filter";
import { countOf, sentenceCase } from "@/lib/ui/labels";
import { SWATCHES } from "@/lib/ui/swatches";
import { useApp } from "./app-provider";
import { Button } from "./button";
import { Dialog } from "./dialog";
import { OptionButton } from "./option-button";

const FACET_TITLES: Record<Facet, string> = {
  colours: "Colour",
  styles: "Style",
  seasons: "Season",
  fits: "Fit",
  availability: "Availability",
};

export const AVAILABILITY_LABELS: Record<Availability, string> = {
  available: "Available",
  laundry: "In the laundry",
  archived: "Archived",
};

function optionLabel(facet: Facet, value: string): string {
  return facet === "availability" ? AVAILABILITY_LABELS[value as Availability] : sentenceCase(value);
}

export function FilterSheet({
  open,
  onClose,
  garments,
  filters,
  shown,
}: {
  open: boolean;
  onClose: () => void;
  garments: readonly Garment[];
  filters: WardrobeFilters;
  shown: number;
}) {
  const { setFilters } = useApp();
  const { colours, styles, seasons, fits, availability } = NO_FILTERS;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Filter and sort"
      placement="side"
      footer={
        <>
          <Button
            look="secondary"
            disabled={activeFacetCount(filters) === 0}
            onClick={() => setFilters({ colours, styles, seasons, fits, availability })}
          >
            Clear
          </Button>
          <Button className="flex-1" onClick={onClose}>
            {shown === 0 ? "Nothing matches" : `Show ${countOf(shown, "item")}`}
          </Button>
        </>
      }
    >
      <OptionGroup title="Sort by">
        <OptionButton chosen={filters.sort === "newest"} onClick={() => setFilters({ sort: "newest" })}>
          Newest
        </OptionButton>
        <OptionButton chosen={filters.sort === "name"} onClick={() => setFilters({ sort: "name" })}>
          Name
        </OptionButton>
      </OptionGroup>
      {FACETS.map((facet) => {
        const options = facetOptions(garments, facet);
        const chosen: readonly string[] = filters[facet];
        // One option cannot narrow anything down. It stays only if it is already on.
        if (options.length < 2 && chosen.length === 0) return null;
        return (
          <OptionGroup key={facet} title={FACET_TITLES[facet]}>
            {options.map((value) => (
              <OptionButton
                key={value}
                chosen={chosen.includes(value)}
                swatch={facet === "colours" ? SWATCHES[value as keyof typeof SWATCHES] : undefined}
                onClick={() => setFilters({ [facet]: toggle(chosen, value) })}
              >
                {optionLabel(facet, value)}
              </OptionButton>
            ))}
          </OptionGroup>
        );
      })}
    </Dialog>
  );
}

function OptionGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="mt-5 first:mt-2">
      <legend className="mb-2.5 font-semibold">{title}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}
