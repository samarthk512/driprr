"use client";

import Link from "next/link";
import type { Garment } from "@/lib/domain/garment";
import type { QueueItem } from "@/lib/ui/queue";
import { garmentName } from "@/lib/ui/labels";
import { GarmentImage } from "./garment-image";
import { Spinner } from "./icons";

/** Only says something when there is something to say. An available, tagged garment is just its picture and name. */
function tileState(garment: Garment, queued: QueueItem | undefined) {
  if (queued?.stage === "tagging") return { text: "Tagging", tone: "text-muted", busy: true };
  switch (garment.processing_status) {
    case "uploaded":
      return { text: "Waiting to be tagged", tone: "text-muted" };
    case "processing":
      return { text: "Tagging", tone: "text-muted", busy: true };
    case "failed":
      return { text: "Could not be tagged", tone: "text-alarm" };
    case "needs_review":
      return { text: "To review", tone: "text-chalk" };
    case "ready":
      if (garment.availability === "laundry") return { text: "In the laundry", tone: "text-muted" };
      if (garment.availability === "archived") return { text: "Archived", tone: "text-muted" };
      return null;
  }
}

export function GarmentTile({ garment, queued, eager }: { garment: Garment; queued?: QueueItem; eager: boolean }) {
  const state = tileState(garment, queued);
  const away = garment.availability !== "available";
  return (
    <Link href={`/wardrobe/${garment.id}`} className="group block rounded-sm focus-visible:outline-offset-4">
      <GarmentImage
        garment={garment}
        eager={eager}
        decorative
        className={`aspect-[4/5] rounded-sm [&_img]:transition-transform [&_img]:duration-300 group-hover:[&_img]:scale-[1.03] ${away ? "[&_img]:opacity-55" : ""}`}
      />
      <p className="mt-2 line-clamp-2 text-[0.9375rem] leading-snug font-medium">{garmentName(garment)}</p>
      {state && (
        <p className={`mt-0.5 flex items-center gap-1.5 text-sm ${state.tone}`}>
          {state.busy && <Spinner className="size-3" />}
          {state.text}
        </p>
      )}
    </Link>
  );
}
