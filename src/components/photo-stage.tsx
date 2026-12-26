"use client";

import { useState } from "react";
import type { Garment } from "@/lib/domain/garment";
import { GarmentImage } from "./garment-image";
import { HangerIcon, PhotosIcon } from "./icons";

/** The large picture. The original photo is always one tap away, because a cutout can hide a detail. */
export function PhotoStage({ garment, className = "" }: { garment: Garment; className?: string }) {
  const [original, setOriginal] = useState(false);
  return (
    <div className={`relative ${className}`}>
      <GarmentImage garment={garment} size="large" original={original} eager className="size-full rounded-md" />
      {garment.cutout_url && garment.original_url && (
        <button
          type="button"
          onClick={() => setOriginal(!original)}
          title={original ? "Show cutout" : "Show original photo"}
          className="absolute right-2 bottom-2 inline-flex size-11 items-center justify-center rounded-md bg-page text-ink shadow-sm lg:w-auto lg:gap-2 lg:px-3.5"
        >
          {original ? <HangerIcon /> : <PhotosIcon />}
          <span className="text-sm font-medium max-lg:sr-only">{original ? "Show cutout" : "Show original photo"}</span>
        </button>
      )}
    </div>
  );
}
