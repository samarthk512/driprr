"use client";

import { useEffect, useId, useState } from "react";
import type { Place } from "@/lib/domain/outfit";
import { api } from "@/lib/ui/api";
import { failureCopy } from "@/lib/ui/failures";
import { placeText } from "@/lib/ui/outfit-text";
import { SearchIcon, Spinner } from "./icons";

const TYPING_MS = 300;

type Search = { status: "idle" | "busy" } | { status: "found"; places: Place[] } | { status: "failed"; error: string };

/** Search and pick a city. Saves the choice, then says so. */
export function CityPicker({ onPicked }: { onPicked: (place: Place) => void }) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState<Search>({ status: "idle" });
  const [saving, setSaving] = useState<Place | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wanted = query.trim();

  useEffect(() => {
    if (wanted.length < 2) return;
    let live = true;
    const timer = setTimeout(async () => {
      setSearch({ status: "busy" });
      try {
        const places = await api.searchPlaces(wanted);
        if (live) setSearch({ status: "found", places });
      } catch (cause) {
        if (live) setSearch({ status: "failed", error: failureCopy(cause) });
      }
    }, TYPING_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [wanted]);

  async function pick(place: Place) {
    if (saving) return;
    setSaving(place);
    setError(null);
    try {
      await api.setPlace(place);
      onPicked(place);
    } catch (cause) {
      setError(failureCopy(cause));
    }
    setSaving(null);
  }

  const places = wanted.length >= 2 && search.status === "found" ? search.places : [];
  const message =
    wanted.length < 2
      ? null
      : search.status === "failed"
        ? search.error
        : search.status === "found" && places.length === 0
          ? "No city found. Check the spelling, or try a larger place nearby."
          : null;

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-semibold">
        Find your city
      </label>
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-3.5 left-3.5 size-5 text-muted" />
        <input
          id={id}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          maxLength={80}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="For example Leeds"
          className="h-12 w-full rounded-md border border-control bg-raised pr-11 pl-11 text-base placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
        />
        {wanted.length >= 2 && search.status === "busy" && <Spinner className="absolute top-4 right-4 size-4" />}
      </div>
      <p role="status" className={message ? "mt-3 text-[0.9375rem]" : "sr-only"}>
        {message ?? (places.length > 0 ? `${places.length} found` : "")}
      </p>
      {places.length > 0 && (
        <ul className="mt-2 divide-y divide-line">
          {places.map((place) => (
            <li key={`${place.latitude} ${place.longitude} ${place.name}`}>
              <button
                type="button"
                aria-disabled={saving !== null || undefined}
                onClick={() => void pick(place)}
                className="flex min-h-13 w-full items-center gap-3 rounded-sm py-2 text-left hover:bg-line/40"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{place.name}</span>
                  <span className="block text-sm text-muted">{placeText({ ...place, name: "" })}</span>
                </span>
                {saving === place && <Spinner />}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="mt-3 font-medium text-alarm">
          {error}
        </p>
      )}
    </div>
  );
}
