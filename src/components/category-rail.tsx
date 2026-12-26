"use client";

import { useEffect, useRef } from "react";
import { CATEGORIES, type Category } from "@/lib/domain/taxonomy";
import { CATEGORY_PLURALS } from "@/lib/ui/labels";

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
  const rail = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = rail.current;
    const chosen = list?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (list && chosen) list.scrollTo({ left: chosen.offsetLeft - 16, behavior: "smooth" });
  }, [value]);

  const options = [null, ...CATEGORIES] as const;
  return (
    <div
      ref={rail}
      role="group"
      aria-label="Category"
      className="no-scrollbar relative -mx-4 flex gap-x-5 overflow-x-auto px-4 sm:-mx-6 sm:gap-x-7 sm:px-6 lg:-mx-10 lg:px-10"
    >
      {options.map((category) => {
        const count = counts[category ?? "all"];
        const chosen = value === category;
        return (
          <button
            key={category ?? "all"}
            type="button"
            aria-pressed={chosen}
            onClick={() => onChange(category)}
            className={`type-wide inline-flex min-h-12 shrink-0 items-center text-[1.625rem] transition-colors sm:text-4xl ${
              chosen ? "text-ink" : count === 0 ? "text-control hover:text-ink" : "text-muted hover:text-ink"
            }`}
          >
            {category ? CATEGORY_PLURALS[category] : "All"}
            <span className="ml-1 self-start pt-2 font-sans text-xs text-muted font-medium tracking-normal tabular-nums">
              {count}
              <span className="sr-only">{count === 1 ? " item" : " items"}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
