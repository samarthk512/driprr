"use client";

import { useEffect, useState } from "react";
import type { Garment } from "@/lib/domain/garment";
import type { GarmentModel } from "@/lib/domain/model";
import { api } from "@/lib/ui/api";
import { failureCopy, toFailure } from "@/lib/ui/failures";

const CHECK_EVERY = 5_000;

/** The shared texts talk about tagging. */
function copy(error: unknown): string {
  const { code } = toFailure(error);
  if (code === "quota_exceeded") return "All 3D models of this trial have been used.";
  if (code === "ai_unavailable") return "The 3D service said no. The fal.ai key may be wrong or its credit used up.";
  return failureCopy(error);
}

/** A garment's 3D model: loads it, starts it and follows it until it is done. Only shoes are ever asked about. */
export function useModel(garment: Garment) {
  const { id } = garment;
  const asks = garment.category === "footwear";
  const [model, setModel] = useState<GarmentModel | null>(null);
  const [shown, setShown] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const making = model?.state === "making";

  useEffect(() => {
    if (!asks) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function look() {
      try {
        const next = await api.getModel(id);
        if (stopped) return;
        setModel(next);
        // It was being made a moment ago, so this is what the user is waiting for.
        if (making && next.state === "ready") setShown(true);
      } catch {
        // 3D is an extra: without an answer the page simply stays as it is.
      }
      if (making && !stopped) timer = setTimeout(look, CHECK_EVERY);
    }
    if (making) timer = setTimeout(look, CHECK_EVERY);
    else void look();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [asks, id, making]);

  async function start() {
    setStarting(true);
    setError(null);
    try {
      setModel(await api.makeModel(id));
    } catch (cause) {
      setError(copy(cause));
    }
    setStarting(false);
  }

  return { state: asks ? model?.state ?? "off" : "off", url: model?.url ?? null, shown, setShown, starting, start, error };
}
