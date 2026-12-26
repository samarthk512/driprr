import type { Garment } from "@/lib/domain/garment";
import { AVAILABILITIES, CATEGORIES, COLOURS, FITS, SEASONS, STYLE_TAGS, type Availability, type Category } from "@/lib/domain/taxonomy";

export type SortOrder = "newest" | "name";

export interface WardrobeFilters {
  query: string;
  category: Category | null;
  colours: string[];
  seasons: string[];
  fits: string[];
  styles: string[];
  /** Empty means everything except archived. */
  availability: Availability[];
  sort: SortOrder;
}

export const NO_FILTERS: WardrobeFilters = {
  query: "",
  category: null,
  colours: [],
  seasons: [],
  fits: [],
  styles: [],
  availability: [],
  sort: "newest",
};

/** The groups that live in the filter sheet. Category and search have their own controls. */
export const FACETS = ["colours", "styles", "seasons", "fits", "availability"] as const;
export type Facet = (typeof FACETS)[number];

const normalise = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

function searchText(garment: Garment): string {
  return normalise(
    [
      garment.name,
      garment.brand,
      garment.product,
      garment.colourway,
      garment.category,
      garment.subcategory,
      garment.main_colour,
      ...garment.secondary_colours,
      garment.pattern,
      garment.material,
      garment.fit,
      ...garment.style_tags,
      ...garment.seasons,
      garment.formality,
    ]
      .filter(Boolean)
      .join(" "),
  );
}

function matchesQuery(garment: Garment, query: string): boolean {
  const words = normalise(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = searchText(garment);
  return words.every((word) => text.includes(word));
}

const facetValues: Record<Facet, (garment: Garment) => readonly (string | null)[]> = {
  colours: (garment) => [garment.main_colour, ...garment.secondary_colours],
  styles: (garment) => garment.style_tags,
  seasons: (garment) => garment.seasons,
  fits: (garment) => [garment.fit],
  availability: (garment) => [garment.availability],
};

function matchesFacet(garment: Garment, facet: Facet, chosen: readonly string[]): boolean {
  if (chosen.length === 0) return facet !== "availability" || garment.availability !== "archived";
  return facetValues[facet](garment).some((value) => value !== null && chosen.includes(value));
}

export function sortGarments(garments: readonly Garment[], sort: SortOrder): Garment[] {
  const newestFirst = (a: Garment, b: Garment) => Date.parse(b.created_at) - Date.parse(a.created_at);
  return [...garments].sort((a, b) => {
    if (sort === "newest") return newestFirst(a, b);
    // Items without a name yet go last rather than under an empty string.
    if (!a.name || !b.name) return Number(!a.name) - Number(!b.name) || newestFirst(a, b);
    return a.name.localeCompare(b.name, "en-GB", { sensitivity: "base", numeric: true }) || newestFirst(a, b);
  });
}

/** Options within a group widen the result, groups narrow it. */
export function applyFilters(garments: readonly Garment[], filters: WardrobeFilters): Garment[] {
  const found = garments.filter(
    (garment) =>
      (filters.category === null || garment.category === filters.category) &&
      FACETS.every((facet) => matchesFacet(garment, facet, filters[facet])) &&
      matchesQuery(garment, filters.query),
  );
  return sortGarments(found, filters.sort);
}

const VOCABULARY: Record<Facet, readonly string[]> = {
  colours: COLOURS,
  styles: STYLE_TAGS,
  seasons: SEASONS,
  fits: FITS,
  availability: AVAILABILITIES,
};

/** Only offers values some garment has, so no option leads to a guaranteed blank page. */
export function facetOptions(garments: readonly Garment[], facet: Facet): string[] {
  const present = new Set(garments.flatMap((garment) => facetValues[facet](garment)).filter((value) => value !== null));
  const known = VOCABULARY[facet].filter((value) => present.has(value));
  const custom = [...present].filter((value) => !VOCABULARY[facet].includes(value)).sort();
  return [...known, ...custom];
}

/** Counts for the category rail. They follow every other filter, so a count is what tapping will show. */
export function categoryCounts(garments: readonly Garment[], filters: WardrobeFilters): Record<Category | "all", number> {
  const pool = applyFilters(garments, { ...filters, category: null });
  const counts = { all: pool.length } as Record<Category | "all", number>;
  for (const category of CATEGORIES) counts[category] = pool.filter((garment) => garment.category === category).length;
  return counts;
}

export function activeFacetCount(filters: WardrobeFilters): number {
  return FACETS.reduce((total, facet) => total + filters[facet].length, 0);
}

export function isFiltering(filters: WardrobeFilters): boolean {
  return filters.query.trim() !== "" || filters.category !== null || activeFacetCount(filters) > 0;
}

export function toggle<T>(values: readonly T[], value: T): T[] {
  return values.includes(value) ? values.filter((other) => other !== value) : [...values, value];
}
