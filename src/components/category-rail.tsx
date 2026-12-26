"use client";

import { CATEGORIES, type Category } from "@/lib/domain/taxonomy";
import { CATEGORY_PLURALS } from "@/lib/ui/labels";
import { HeadlineRail } from "./headline-rail";

/** The page's headline and its main filter in one. */
export function CategoryRail({
  value,
  counts,
  onChange,
}: {
  value: Category | null;
  counts: Record<Category | "all", number>;
  onChange: (category: Category | null) => void;
}) {
  return (
    <HeadlineRail
      label="Category"
      options={[null, ...CATEGORIES].map((category) => ({
        value: category,
        label: category ? CATEGORY_PLURALS[category] : "All",
        count: counts[category ?? "all"],
      }))}
      value={value}
      onChange={onChange}
    />
  );
}
