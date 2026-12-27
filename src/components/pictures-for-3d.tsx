"use client";

import { useId, useRef, useState } from "react";
import type { Garment, Side } from "@/lib/domain/garment";
import { createCutout } from "@/lib/images/cutout";
import { PrepareImageError, prepareImage } from "@/lib/images/prepare";
import { api } from "@/lib/ui/api";
import { failureCopy, toFailure } from "@/lib/ui/failures";
import { lensUrl, picturesUrl } from "@/lib/ui/find-online";
import { useApp } from "./app-provider";
import { Button } from "./button";
import { OutIcon, PlusIcon, SearchIcon, Spinner } from "./icons";

const LINK =
  "inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-md border border-control px-4 text-center font-semibold hover:border-ink";

/** Front and back pictures for the 3D model. The user finds them with Google Lens, which has no way in for apps. */
export function PicturesFor3d({ garment }: { garment: Garment }) {
  const lens = lensUrl(garment);
  const pictures = picturesUrl(garment);
  const shoes = garment.category === "footwear";
  return (
    <section className="mt-7">
      <h2 className="font-semibold">Better 3D</h2>
      <p className="mt-1 text-muted">
        Find this item online and save {shoes ? "a picture of each side" : "a picture of the front and one of the back"}. Then add
        them here. Plain background, nobody wearing it.
      </p>
      {(lens || pictures) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {lens && (
            <a href={lens} target="_blank" rel="noopener noreferrer" className={LINK}>
              <OutIcon />
              Google Lens
            </a>
          )}
          {pictures && (
            <a href={pictures} target="_blank" rel="noopener noreferrer" className={LINK}>
              <SearchIcon />
              Search by name
            </a>
          )}
        </div>
      )}
      {lens && <p className="mt-2 text-sm text-muted">Google Lens gets to see this item&rsquo;s photo.</p>}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Slot garment={garment} side="front" title={shoes ? "One side" : "Front"} />
        <Slot garment={garment} side="back" title={shoes ? "Other side" : "Back"} />
      </div>
    </section>
  );
}

function Slot({ garment, side, title }: { garment: Garment; side: Side; title: string }) {
  const app = useApp();
  const input = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = side === "front" ? garment.front_url : garment.back_url;

  async function run(change: () => Promise<Garment | null>, done: string) {
    setBusy(true);
    setError(null);
    try {
      const next = await change();
      if (next) {
        app.put(next);
        app.say(done);
      } else {
        setError("No item found in this picture. Try one on a plain background.");
      }
    } catch (cause) {
      setError(cause instanceof PrepareImageError ? cause.message : failureCopy(cause));
      if (toFailure(cause).code === "not_found") void app.load();
    }
    setBusy(false);
  }

  const add = (file: File) =>
    run(async () => {
      // On the user's own choice of picture, a rough outline beats a refusal. They see the result at once.
      const cutout = await createCutout(await prepareImage(file), { evenIfDoubtful: true });
      return cutout && api.putView(garment.id, side, cutout);
    }, `${title} added`);

  return (
    <div role="group" aria-labelledby={titleId}>
      <h3 id={titleId} className="mb-1.5 text-sm font-medium">
        {title}
      </h3>
      <button
        type="button"
        aria-disabled={busy || undefined}
        onClick={() => !busy && input.current?.click()}
        className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-md border border-control bg-ground text-ink hover:border-ink"
      >
        {url && !busy ? (
          // Signed, short-lived address: the image optimiser would only get in the way.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={`${title}, change it`} className="size-full object-contain p-3" />
        ) : (
          <span className="flex items-center gap-2 font-semibold">
            {busy ? <Spinner /> : <PlusIcon />}
            {busy ? "Working" : "Add picture"}
          </span>
        )}
      </button>
      {url && !busy && (
        <Button
          look="quiet"
          className="mt-1 w-full"
          onClick={() => void run(() => api.deleteView(garment.id, side), `${title} removed`)}
        >
          Remove<span className="sr-only"> {title.toLowerCase()}</span>
        </Button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm font-medium text-alarm">
          {error}
        </p>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        aria-label={`Choose picture: ${title.toLowerCase()}`}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void add(file);
        }}
      />
    </div>
  );
}
