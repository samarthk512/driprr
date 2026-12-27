"use client";

import { useEffect, useEffectEvent, useState } from "react";
import type { Garment } from "@/lib/domain/garment";
import { createCutout } from "@/lib/images/cutout";
import { makeSolid } from "@/lib/solid";

async function load(url: string): Promise<Blob> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.blob();
}

type Solid = { state: "making" | "failed"; url: null } | { state: "ready"; url: string };
const MAKING: Solid = { state: "making", url: null };

/** The garment as a 3D file, made on this device from its photo. Free, and nothing leaves the phone. */
export function useSolid(garment: Garment): Solid {
  // Signed addresses change every hour, the picture behind them does not.
  const [picture, back] = [garment.front_url ?? garment.cutout_url ?? garment.original_url, garment.back_url]
    .map((url) => url?.split("?")[0] ?? null);
  const key = [picture, back, garment.category, garment.subcategory, garment.pattern, garment.material].join("|");
  const [made, setMade] = useState<{ key: string; solid: Solid } | null>(null);

  const make = useEffectEvent(async (): Promise<Blob | null> => {
    const { front_url, cutout_url, original_url, back_url, category, subcategory, pattern, material } = garment;
    // A rough outline is good enough here, although it was not for the wardrobe.
    const ready = front_url ?? cutout_url;
    // Without the back, the front still makes a model.
    const back = back_url ? await load(back_url).catch(() => null) : null;
    const cutout = ready ? await load(ready)
      : original_url ? await createCutout(await load(original_url), { evenIfDoubtful: true }) : null;
    return cutout && makeSolid(cutout, { category, subcategory, pattern, material }, back);
  });

  useEffect(() => {
    let stopped = false;
    let url: string | null = null;
    make().catch(() => null).then((file) => {
      if (stopped) return;
      url = file && URL.createObjectURL(file);
      setMade({ key, solid: url ? { state: "ready", url } : { state: "failed", url: null } });
    });
    return () => {
      stopped = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [key]);

  return made?.key === key ? made.solid : MAKING;
}
