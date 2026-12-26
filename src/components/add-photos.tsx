"use client";

import { useRef } from "react";
import { toReview } from "@/lib/ui/garment-list";
import { countOf } from "@/lib/ui/labels";
import { formatWait, summarise, type QueueItem, type QueueState } from "@/lib/ui/queue";
import { useAccount, useApp, useQueue, useWardrobe } from "./app-provider";
import { BackLink } from "./back-link";
import { Button, IconButton, LinkButton } from "./button";
import { Consent } from "./consent";
import { GarmentImage } from "./garment-image";
import { AlertIcon, CameraIcon, CheckIcon, CloseIcon, HangerIcon, PhotosIcon, Spinner } from "./icons";
import { Notice } from "./notice";
import { DailyLimitNotice, ProgressBar, useSecondsUntil } from "./queue-strip";
import { SignedOutNotice } from "./signed-out-notice";

export function AddPhotos() {
  const { consent } = useAccount();
  const app = useApp();
  const queue = useQueue();

  if (consent === "needed" || queue.pause?.reason === "consent") return <Consent />;
  return (
    <div className="mx-auto max-w-2xl pb-16">
      <BackLink />
      <h1 className="type-wide mt-2 text-[1.75rem]">Add photos</h1>
      {consent === "loading" && (
        <div className="mt-8 flex items-center gap-3 text-muted" role="status">
          <Spinner /> One moment
        </div>
      )}
      {consent === "error" && (
        <div className="mt-6">
          <Notice
            tone="alarm"
            live="alert"
            title="Your account did not load"
            action={
              <Button look="secondary" onClick={() => void app.loadAccount()}>
                Try again
              </Button>
            }
          >
            Check your signal and try again.
          </Notice>
        </div>
      )}
      {consent === "given" && (
        <>
          <Picker first={queue.items.length === 0} />
          {queue.items.length > 0 && <Progress queue={queue} />}
        </>
      )}
    </div>
  );
}

function Picker({ first }: { first: boolean }) {
  const { engine } = useApp();
  const library = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);

  function take(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []);
    // Emptied so that choosing the same photo again still counts as a change.
    input.value = "";
    if (files.length > 0) engine.add(files);
  }

  return (
    <>
      {first && (
        <p className="mt-3 max-w-md text-muted">
          One item per photo, laid flat or on a hanger, with nothing else in view. Choose as many photos as you like.
        </p>
      )}
      <div className="mt-6 grid gap-3 sm:flex">
        <Button look={first ? "primary" : "secondary"} onClick={() => library.current?.click()}>
          <PhotosIcon />
          {first ? "Choose photos" : "Choose more photos"}
        </Button>
        {/* Only offered where a camera is likely. On a laptop it would just open the same file window. */}
        <Button look="secondary" className="pointer-fine:hidden" onClick={() => camera.current?.click()}>
          <CameraIcon />
          Take a photo
        </Button>
      </div>
      <input
        ref={library}
        type="file"
        accept="image/*"
        multiple
        hidden
        aria-label="Choose photos"
        onChange={(event) => take(event.currentTarget)}
      />
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        aria-label="Take a photo"
        onChange={(event) => take(event.currentTarget)}
      />
    </>
  );
}

function Progress({ queue }: { queue: QueueState }) {
  const { engine } = useApp();
  const { garments } = useWardrobe();
  const { total, done, failed, unsaved, untagged, active } = summarise(queue);
  const review = toReview(garments).length;

  return (
    <section aria-label="Progress" className="mt-8">
      <div className="mb-4">
        <div className="mb-2 flex items-baseline justify-between gap-4">
          <h2 className="font-semibold">
            {done} of {countOf(total, "photo")} done
          </h2>
          {done > 0 && (
            <button
              type="button"
              className="-my-3 min-h-11 text-[0.9375rem] text-muted underline-offset-4 hover:underline"
              onClick={() => engine.clearFinished()}
            >
              Clear finished
            </button>
          )}
        </div>
        <ProgressBar state={queue} />
        {active && (
          <p className="mt-2.5 text-[0.9375rem] text-muted">
            {unsaved > 0
              ? "Keep the app open until the photos are uploaded. You can look around in the meantime."
              : "Everything is uploaded. You can look around while the tagging finishes."}
          </p>
        )}
      </div>

      <div className="mb-4 flex flex-col gap-2 empty:hidden">
        {queue.pause?.reason === "busy" && <BusyNotice until={queue.pause.until} />}
        {queue.pause?.reason === "daily_limit" && untagged > 0 && <DailyLimitNotice untagged={untagged} />}
        {queue.pause?.reason === "signed_out" && <SignedOutNotice />}
        {failed > 1 && !active && (
          <Notice
            title={`${failed} photos did not go through`}
            action={
              <Button look="secondary" onClick={() => engine.retryAll()}>
                Retry all
              </Button>
            }
          />
        )}
      </div>

      {review > 0 && !active && (
        <LinkButton href="/wardrobe/review" className="mb-4 w-full sm:w-auto">
          Review {countOf(review, "item")}
        </LinkButton>
      )}

      <ul className="divide-y divide-line border-y border-line">
        {queue.items.map((item) => (
          <ProgressRow key={item.key} item={item} paused={queue.pause?.reason === "daily_limit"} />
        ))}
      </ul>
    </section>
  );
}

function BusyNotice({ until }: { until: number }) {
  const seconds = useSecondsUntil(until);
  return (
    <Notice title="The tagging service is busy">
      {seconds > 0 ? `Carrying on by itself in ${formatWait(seconds)}. ` : "Carrying on in a moment. "}
      Uploads are not affected.
    </Notice>
  );
}

function stageText(item: QueueItem, paused: boolean): string {
  switch (item.stage) {
    case "queued":
      return "Waiting";
    case "preparing":
      return "Preparing";
    case "uploading":
      return "Uploading";
    case "waiting":
      return paused ? "Saved, to be tagged tomorrow" : "Saved, waiting to be tagged";
    case "tagging":
      return "Tagging";
    case "done":
      return "Done";
    case "failed":
      return item.error ?? "Did not go through";
  }
}

function ProgressRow({ item, paused }: { item: QueueItem; paused: boolean }) {
  const { engine } = useApp();
  const { garments } = useWardrobe();
  const garment = garments.find((candidate) => candidate.id === item.garmentId);
  const working = item.stage === "preparing" || item.stage === "uploading" || item.stage === "tagging";
  const name = garment?.name ?? item.label;

  return (
    <li className="flex items-center gap-3.5 py-2.5">
      {garment ? (
        <GarmentImage garment={garment} size="thumb" decorative className="h-16 w-13 shrink-0 rounded-sm" />
      ) : (
        <span className="relative flex h-16 w-13 shrink-0 items-center justify-center overflow-hidden rounded-sm bg-ground text-ground-ink/60">
          {item.previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local blob, there is nothing to optimise
            <img src={item.previewUrl} alt="" className="absolute inset-0 size-full object-cover" />
          ) : (
            <HangerIcon />
          )}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{name}</p>
        <p className={`flex items-start gap-1.5 text-sm ${item.stage === "failed" ? "text-alarm" : "text-muted"}`}>
          {working && <Spinner className="mt-1 size-3" />}
          {item.stage === "failed" && <AlertIcon className="mt-0.5 size-4" />}
          {stageText(item, paused)}
        </p>
      </div>
      {item.stage === "done" && <CheckIcon className="mr-2 size-5 text-chalk" />}
      {item.stage === "failed" && (
        <>
          <Button
            look="secondary"
            className="min-h-11 px-3.5 text-[0.9375rem]"
            aria-label={`Retry ${name}`}
            onClick={() => engine.retry([item.key])}
          >
            Retry
          </Button>
          <IconButton label={`Remove ${name} from this list`} className="-ml-2" onClick={() => engine.remove([item.key])}>
            <CloseIcon />
          </IconButton>
        </>
      )}
    </li>
  );
}
