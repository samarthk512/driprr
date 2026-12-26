"use client";

import { useState } from "react";
import type { Garment } from "@/lib/domain/garment";
import { garmentName } from "@/lib/ui/labels";
import { useApp } from "./app-provider";
import { HangerIcon } from "./icons";

/**
 * A garment on the studio ground: the cutout with room to breathe, or the original photo edge to edge.
 * A plain <img>, because the addresses are private, signed and short-lived, and must not pass through a shared cache.
 */
export function GarmentImage({
  garment,
  size = "tile",
  original = false,
  eager = false,
  decorative = false,
  className = "",
}: {
  garment: Garment;
  size?: "tile" | "large" | "thumb";
  original?: boolean;
  eager?: boolean;
  decorative?: boolean;
  className?: string;
}) {
  const { refreshImages } = useApp();
  const [broken, setBroken] = useState<string | null>(null);
  const cutout = original ? null : garment.cutout_url;
  const src = cutout ?? garment.original_url;
  const inset = { tile: "p-[9%]", large: "p-[7%]", thumb: "p-1" }[size];

  return (
    <div className={`relative overflow-hidden bg-ground ${className}`}>
      {src && src !== broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={src}
          src={src}
          alt={decorative ? "" : garmentName(garment)}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
          onError={() => {
            setBroken(src);
            refreshImages();
          }}
          className={`absolute inset-0 size-full ${cutout ? `object-contain ${inset}` : size === "large" ? "object-contain" : "object-cover"}`}
        />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center text-ground-ink/60">
          <HangerIcon className={size === "thumb" ? "size-5" : "size-10"} />
          {!decorative && <span className="sr-only">{garmentName(garment)}, photo not available</span>}
        </span>
      )}
    </div>
  );
}
