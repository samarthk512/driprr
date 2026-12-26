"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { formatWait, summarise, type QueueState } from "@/lib/ui/queue";
import { countOf } from "@/lib/ui/labels";
import { useApp, useQueue, useWardrobe } from "./app-provider";
import { Button } from "./button";
import { AlertIcon, ChevronRightIcon, Spinner } from "./icons";
import { Notice } from "./notice";

const everyHalfSecond = (tick: () => void) => {
  const timer = setInterval(tick, 500);
  return () => clearInterval(timer);
};
const never = () => () => {};
const currentSecond = () => Math.ceil(Date.now() / 1000);

/** Counts down once a second, only while something is waiting. */
export function useSecondsUntil(time: number | null): number {
  const now = useSyncExternalStore(time === null ? never : everyHalfSecond, currentSecond, () => 0);
  return time === null ? 0 : Math.max(0, Math.ceil(time / 1000) - now);
}

export function ProgressBar({ state }: { state: QueueState }) {
  const { total, done } = summarise(state);
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);
  return (
    <div className="h-1 overflow-hidden rounded-full bg-control/30">
      <div className="h-full rounded-full bg-chalk transition-[width] duration-500" style={{ width: `${percent}%` }} />
    </div>
  );
}

/** The queue as seen from the wardrobe: what is still going on, or what needs a hand. */
export function QueueStrip() {
  const { engine } = useApp();
  const { garments } = useWardrobe();
  const queue = useQueue();
  const { total, done, failed, untagged, active } = summarise(queue);
  const seconds = useSecondsUntil(queue.pause?.reason === "busy" ? queue.pause.until : null);

  const queuedIds = new Set(queue.items.filter((item) => item.stage !== "done").map((item) => item.garmentId));
  const leftOver = garments.filter((garment) => garment.processing_status === "failed" && !queuedIds.has(garment.id));

  if (active) {
    return (
      <Link href="/wardrobe/add" className="block rounded-md bg-line/45 px-4 py-3 hover:bg-line/70">
        <span className="flex items-center gap-2.5">
          <Spinner className="size-3.5" />
          <span className="flex-1 font-semibold">
            {done} of {countOf(total, "photo")} done
            {failed > 0 && `, ${failed} did not go through`}
          </span>
          <ChevronRightIcon />
        </span>
        <span className="mt-2.5 block">
          <ProgressBar state={queue} />
        </span>
        {seconds > 0 && (
          <span className="mt-2 block text-sm text-muted">
            The tagging service is busy. Carrying on in {formatWait(seconds)}.
          </span>
        )}
      </Link>
    );
  }
  if (queue.pause?.reason === "daily_limit" && untagged > 0) return <DailyLimitNotice untagged={untagged} />;
  if (queue.pause && queue.pause.reason !== "busy") {
    return (
      <StripLink href="/wardrobe/add" text={queue.pause.reason === "consent" ? "Photos are waiting for your agreement" : "Photos are waiting for you to sign in"} />
    );
  }
  if (failed > 0) return <StripLink href="/wardrobe/add" text={`${countOf(failed, "photo")} did not go through`} />;
  if (leftOver.length > 0) {
    return (
      <Notice
        title={`${countOf(leftOver.length, "item")} could not be tagged`}
        action={
          <Button look="secondary" className="min-h-11" onClick={() => engine.pickUp(leftOver)}>
            Try again
          </Button>
        }
      />
    );
  }
  return null;
}

export function DailyLimitNotice({ untagged }: { untagged: number }) {
  return (
    <Notice live="status" title="That is all the tagging for today">
      There is a daily limit. {countOf(untagged, "photo is", "photos are")} saved and will be tagged when you open the app
      tomorrow.
    </Notice>
  );
}

function StripLink({ href, text }: { href: string; text: string }) {
  return (
    <Link href={href} className="flex min-h-12 items-center gap-2.5 rounded-md bg-alarm-wash px-4 py-3 font-semibold hover:ring-1 hover:ring-alarm">
      <AlertIcon className="size-5 text-alarm" />
      <span className="flex-1">{text}</span>
      <ChevronRightIcon />
    </Link>
  );
}
