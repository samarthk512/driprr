"use client";

import { useEffect, useRef } from "react";

export interface RailOption<T> {
  value: T;
  label: string;
  count?: number;
}

/** A page's headline and its main choice in one. */
export function HeadlineRail<T extends string | null>({
  label,
  options,
  value,
  onChange,
  long = false,
}: {
  label: string;
  options: readonly RailOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Many options: a size at which they all fit next to each other on a laptop. */
  long?: boolean;
}) {
  const rail = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = rail.current;
    const chosen = list?.querySelector<HTMLElement>("[aria-pressed=true]");
    const first = list?.querySelector<HTMLElement>("button");
    // Lines the choice up with the page's own edge, whatever its padding is.
    if (list && chosen && first) list.scrollTo({ left: chosen.offsetLeft - first.offsetLeft, behavior: "smooth" });
  }, [value]);

  return (
    <div
      ref={rail}
      role="group"
      aria-label={label}
      className="no-scrollbar relative -mx-4 flex gap-x-5 overflow-x-auto px-4 sm:-mx-6 sm:gap-x-7 sm:px-6 lg:-mx-10 lg:px-10"
    >
      {options.map((option) => {
        const chosen = value === option.value;
        return (
          <button
            key={option.value ?? "all"}
            type="button"
            aria-pressed={chosen}
            onClick={() => onChange(option.value)}
            className={`type-wide inline-flex min-h-12 shrink-0 items-center text-[1.625rem] transition-colors ${long ? "sm:text-[1.75rem]" : "sm:text-4xl"} ${
              chosen ? "text-ink" : option.count === 0 ? "text-control hover:text-ink" : "text-muted hover:text-ink"
            }`}
          >
            {option.label}
            {option.count !== undefined && (
              <span className="ml-1 self-start pt-2 font-sans text-xs text-muted font-medium tracking-normal tabular-nums">
                {option.count}
                <span className="sr-only">{option.count === 1 ? " item" : " items"}</span>
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
