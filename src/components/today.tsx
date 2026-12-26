"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { OCCASIONS, type Occasion, type Outfit, type Slot, type TodayPlan } from "@/lib/domain/outfit";
import { failureCopy, toFailure } from "@/lib/ui/failures";
import { NO_FILTERS } from "@/lib/ui/filter";
import { garmentName } from "@/lib/ui/labels";
import { planOf } from "@/lib/ui/outfit-engine";
import { hoursText, occasionLabel, outfitInWords, SLOT_LABELS, weatherText } from "@/lib/ui/outfit-text";
import { todayView, type MissingHelp } from "@/lib/ui/today-view";
import { useAccount, useApp, useOutfits, useWardrobe } from "./app-provider";
import { Button, IconButton, LinkButton } from "./button";
import { CityPicker } from "./city-picker";
import { Dialog } from "./dialog";
import { EmptyWardrobe } from "./empty-wardrobe";
import { HeadlineRail } from "./headline-rail";
import {
  AlertIcon, BookmarkIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, HeartIcon, PlaceIcon, RedoIcon, SwapIcon,
} from "./icons";
import { NotTodaySheet } from "./not-today-sheet";
import { OutfitFlick } from "./outfit-flick";
import { OutfitStage, OutfitStageSkeleton } from "./outfit-stage";
import { QueueStrip } from "./queue-strip";
import { SignedOutNotice } from "./signed-out-notice";
import { SwapSheet } from "./swap-sheet";

const COLUMNS = "mt-3 lg:mt-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] lg:gap-10 xl:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] xl:gap-12";
const STAGE = "h-[calc(100svh-25rem)] min-h-80 sm:h-[56svh] lg:h-[calc(100dvh-13rem)]";
/** Coming back to the tab after this long is worth asking for news. */
const STALE_MS = 5 * 60_000;
/** An outfit flicked past does not need better wording. */
const LOOKING_MS = 900;

const OCCASION_OPTIONS = OCCASIONS.map((occasion) => ({ value: occasion, label: occasionLabel(occasion) }));

export function Today() {
  const app = useApp();
  const state = useOutfits();
  const wardrobe = useWardrobe();
  const { today } = state;

  useEffect(() => {
    app.outfits.clearProblem();
    app.outfits.openToday();
    const onVisible = () => {
      if (document.visibilityState === "visible") app.outfits.openToday(STALE_MS);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [app]);

  const plan = planOf(state);
  const view = todayView({ ...today, plan, wardrobe });

  if (view.kind === "empty") {
    return (
      <EmptyWardrobe>
        Outfits are made from your own clothes. Photograph a top, trousers and a pair of shoes to get your first one.
      </EmptyWardrobe>
    );
  }
  if (view.kind === "error") {
    return (
      <div className="max-w-md py-16">
        <h1 className="type-wide text-2xl">Today&rsquo;s outfit did not load</h1>
        {toFailure(view.error).code === "unauthenticated" ? (
          <div className="mt-5">
            <SignedOutNotice />
          </div>
        ) : (
          <p role="alert" className="mt-3 text-muted">
            {failureCopy(view.error)}
          </p>
        )}
        <Button className="mt-6" onClick={() => app.outfits.reloadToday()}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <>
      <h1 className="sr-only">Today&rsquo;s outfit</h1>
      <HeadlineRail<Occasion | "">
        label="What is today for?"
        long
        options={OCCASION_OPTIONS}
        value={plan?.occasion ?? ""}
        onChange={(occasion) => occasion && app.outfits.chooseOccasion(occasion)}
      />
      {view.kind === "loading" || !plan ? (
        <Loading />
      ) : view.kind === "missing" ? (
        <Missing help={view.help} busy={today.busy !== null} problem={state.problem} />
      ) : (
        <Suggestions plan={plan} view={view} />
      )}
    </>
  );
}

function Suggestions({ plan, view }: { plan: TodayPlan; view: Extract<ReturnType<typeof todayView>, { kind: "outfits" }> }) {
  const app = useApp();
  const { consent } = useAccount();
  const { today, liked, problem } = useOutfits();
  const [swapping, setSwapping] = useState<Slot | null>(null);
  const [refusing, setRefusing] = useState(false);

  // Once something is worn the day is settled, until the user wants to look again.
  const settled = view.worn !== null && !today.changing;
  const outfits = settled && view.worn ? [view.worn] : view.outfits;
  const outfit = settled && view.worn ? view.worn : view.shown;
  const index = settled ? 0 : view.index;
  const worn = outfit.worn_days.includes(plan.day);
  const planning = today.busy === "occasion" || today.busy === "another";
  const others = outfits.filter((other) => other.id !== outfit.id);

  useEffect(() => {
    if (consent !== "given") return;
    const timer = setTimeout(() => void app.outfits.explain(outfit.id), LOOKING_MS);
    return () => clearTimeout(timer);
  }, [app, outfit.id, consent]);

  const step = (by: number) => {
    const next = outfits[index + by];
    if (next) app.outfits.show(next.id);
  };

  return (
    <>
      <Weather plan={plan} />
      <div className={`${COLUMNS} pb-44 sm:pb-16 ${planning ? "opacity-50" : ""} transition-opacity duration-200`} aria-busy={planning}>
        <div className="lg:sticky lg:top-4 lg:self-start">
          <OutfitFlick outfits={outfits} index={index} onShow={app.outfits.show} onPick={setSwapping} className={STAGE} />
        </div>

        <div className="lg:pb-10">
          <div className="mt-1.5 flex min-h-11 items-center lg:mt-0">
            {settled ? (
              <p className="flex items-center gap-2 font-semibold">
                <CheckIcon className="size-5 text-chalk" />
                Wearing this today
                <button
                  type="button"
                  aria-label="Undo, I am not wearing this"
                  onClick={() => void app.outfits.unwear(outfit)}
                  className="min-h-11 px-2 text-[0.9375rem] font-medium text-muted underline underline-offset-4 hover:text-ink"
                >
                  Undo
                </button>
              </p>
            ) : (
              outfits.length > 1 && (
                <div role="group" aria-label="Choose an outfit" className="-ml-3 flex items-center">
                  <IconButton label="Previous outfit" disabled={index === 0} onClick={() => step(-1)} className="disabled:opacity-35">
                    <ChevronLeftIcon />
                  </IconButton>
                  <span className="text-[0.9375rem] text-muted tabular-nums">
                    {index + 1} of {outfits.length}
                  </span>
                  <IconButton label="Next outfit" disabled={index === outfits.length - 1} onClick={() => step(1)} className="disabled:opacity-35">
                    <ChevronRightIcon />
                  </IconButton>
                </div>
              )
            )}
            <div className="-mr-3 ml-auto flex">
              <Toggle on={outfit.id in liked} label="More like this" onClick={() => void app.outfits.toggleLike(outfit)}>
                <HeartIcon on={outfit.id in liked} />
              </Toggle>
              <Toggle on={outfit.saved} label="Save this outfit" onClick={() => void app.outfits.setSaved(outfit, !outfit.saved)}>
                <BookmarkIcon on={outfit.saved} />
              </Toggle>
            </div>
          </div>

          <p role="status" className="sr-only">
            {planning
              ? "Putting an outfit together"
              : `${settled || outfits.length === 1 ? "Outfit" : `Outfit ${index + 1} of ${outfits.length}`}: ${outfitInWords(outfit)}`}
          </p>

          {/* Room for four lines, so better wording can arrive without moving what is below. */}
          <p key={outfit.explanation} className="mt-1 min-h-24 animate-[fade-in_300ms_ease-out] leading-6 text-pretty lg:mt-3 lg:text-[1.0625rem]">
            {outfit.explanation}
          </p>
          {outfit.compromises.length > 0 && (
            <ul className="mt-2 mb-4 space-y-1.5">
              {outfit.compromises.map(({ rule, text }) => (
                <li key={rule} className="flex gap-2.5 text-[0.9375rem] leading-snug text-muted">
                  <AlertIcon className="mt-px size-[1.125rem]" />
                  {text}
                </li>
              ))}
            </ul>
          )}

          <ActionBar problem={problem}>
            {settled ? (
              <Button look="secondary" className="flex-1" onClick={() => app.outfits.startChanging()}>
                Wear something else
              </Button>
            ) : (
              <Button look="secondary" busy={today.busy === "another"} onClick={() => setRefusing(true)}>
                Not today
              </Button>
            )}
            {settled ? null : worn ? (
              <Button look="secondary" className="flex-1" onClick={() => void app.outfits.unwear(outfit)}>
                Not wearing this
              </Button>
            ) : (
              <Button className="flex-1" onClick={() => void app.outfits.wearToday(outfit)}>
                {view.worn ? "Wear this instead" : "Wear this"}
              </Button>
            )}
          </ActionBar>

          <section className="mt-4 lg:mt-8">
            <h2 className="font-semibold">In this outfit</h2>
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {outfit.items.map(({ slot, garment }) => (
                <li key={slot}>
                  <button
                    type="button"
                    onClick={() => setSwapping(slot)}
                    className="flex min-h-13 w-full items-center gap-3 py-2 text-left hover:bg-line/30"
                  >
                    <span className="w-28 shrink-0 text-[0.9375rem] text-muted">{SLOT_LABELS[slot]}</span>
                    <span className="min-w-0 flex-1 font-medium">{garmentName(garment)}</span>
                    <SwapIcon className="size-5 text-muted" />
                    <span className="sr-only">Swap</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          {!settled && (
            <section className="mt-8">
              {others.length > 0 && (
                <>
                  <h2 className="font-semibold">Or wear</h2>
                  <ul className="mt-2.5 grid grid-cols-2 gap-2.5 sm:gap-4">
                    {others.map((other) => (
                      <li key={other.id}>
                        <AlternativeCard
                          outfit={other}
                          onChoose={() => {
                            app.outfits.show(other.id);
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <Button look="quiet" className="mt-3 -ml-3" busy={today.busy === "another"} onClick={() => void showOthers()}>
                <RedoIcon />
                {others.length > 0 ? "Show others" : "Show another"}
              </Button>
            </section>
          )}
          <WeatherCredit plan={plan} />
        </div>
      </div>

      <SwapSheet outfit={outfit} slot={swapping} day={plan.day} onClose={() => setSwapping(null)} />
      <NotTodaySheet outfit={outfit} open={refusing} onClose={() => setRefusing(false)} />
    </>
  );

  async function showOthers() {
    if (await app.outfits.another()) window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

function Toggle({ on, label, onClick, children }: { on: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <IconButton label={label} title={label} aria-pressed={on} onClick={onClick}>
      <span className={on ? "text-chalk" : ""}>{children}</span>
    </IconButton>
  );
}

function AlternativeCard({ outfit, onChoose }: { outfit: Outfit; onChoose: () => void }) {
  return (
    <button type="button" onClick={onChoose} className="block w-full rounded-sm text-left focus-visible:outline-offset-4">
      <span aria-hidden className="block">
        <OutfitStage items={outfit.items} size="card" className="aspect-[4/5]" />
      </span>
      <span className="mt-2 line-clamp-2 text-[0.9375rem] leading-snug font-medium">{outfitInWords(outfit)}</span>
    </button>
  );
}

/** Under the thumb on phones, above the tab bar. In the text column on larger screens. */
function ActionBar({ problem, children }: { problem: string | null; children: React.ReactNode }) {
  return (
    <div className="bottom-[calc(3.5rem+env(safe-area-inset-bottom))] fixed inset-x-0 z-10 bg-linear-to-t from-page from-75% to-transparent px-4 pt-5 pb-3 sm:static sm:mt-4 sm:bg-none sm:p-0 lg:mt-6">
      {problem && (
        <p role="alert" className="mb-2.5 rounded-md bg-alarm-wash px-4 py-3 text-[0.9375rem] font-medium">
          {problem}
        </p>
      )}
      <div className="flex gap-3">{children}</div>
    </div>
  );
}

function Weather({ plan }: { plan: TodayPlan }) {
  const app = useApp();
  const [choosing, setChoosing] = useState(false);
  const line = "flex min-h-7 flex-wrap items-center gap-x-2.5 text-[0.9375rem] text-muted";

  if (plan.weather) {
    return (
      <p className={line}>
        <span className="font-semibold text-ink">{weatherText(plan.weather)}</span>
        <span>
          {plan.weather.place}, {hoursText(plan.weather.hours)}
        </span>
      </p>
    );
  }
  if (plan.weather_status !== "no_location") {
    return <p className={line}>No forecast right now, so weather is not counted.</p>;
  }
  return (
    <>
      <button
        type="button"
        onClick={() => setChoosing(true)}
        className="-my-2 inline-flex min-h-11 items-center gap-1.5 text-[0.9375rem] font-medium underline underline-offset-4"
      >
        <PlaceIcon className="size-[1.125rem]" />
        Set your city to dress for the weather
      </button>
      <Dialog open={choosing} onClose={() => setChoosing(false)} title="Your city">
        <CityPicker
          onPicked={(place) => {
            setChoosing(false);
            app.say(`City set to ${place.name}`);
            app.outfits.reloadToday();
          }}
        />
      </Dialog>
    </>
  );
}

function WeatherCredit({ plan }: { plan: TodayPlan }) {
  if (!plan.weather) return null;
  return (
    <p className="mt-4 text-xs text-muted">
      <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline underline-offset-2">
        Weather data by Open-Meteo.com
      </a>
    </p>
  );
}

function Loading() {
  return (
    <div aria-busy>
      <p role="status" className="sr-only">
        Putting today&rsquo;s outfit together
      </p>
      <div aria-hidden className="mt-1.5 h-4 w-56 animate-pulse rounded-sm bg-line/60" />
      <div aria-hidden className={`${COLUMNS} pb-44 sm:pb-16`}>
        <OutfitStageSkeleton className={`${STAGE} mt-[0.8rem]`} />
        <div className="mt-6 animate-pulse space-y-2.5 lg:mt-14">
          <div className="h-4 rounded-sm bg-line/60" />
          <div className="h-4 w-4/5 rounded-sm bg-line/60" />
        </div>
      </div>
    </div>
  );
}

function Missing({ help, busy, problem }: { help: MissingHelp; busy: boolean; problem: string | null }) {
  const app = useApp();
  const router = useRouter();
  return (
    <div className={`max-w-md pt-10 pb-44 sm:pt-16 ${busy ? "opacity-50" : ""}`} aria-busy={busy}>
      <h2 className="type-wide text-[1.75rem] text-balance">{help.title}</h2>
      {help.causes.map((cause) => (
        <p key={cause} className="mt-3 text-muted">
          {cause}
        </p>
      ))}
      <div className="mt-7 flex flex-wrap gap-3">
        {help.fix === "review" && <LinkButton href="/wardrobe/review">Review them</LinkButton>}
        {help.fix === "laundry" && (
          <Button
            onClick={() => {
              app.setFilters({ ...NO_FILTERS, availability: ["laundry"] });
              router.push("/wardrobe");
            }}
          >
            See what is in the laundry
          </Button>
        )}
        <LinkButton href="/wardrobe/add" look={help.fix === "add" ? "primary" : "secondary"}>
          Add photos
        </LinkButton>
      </div>
      {problem && (
        <p role="alert" className="mt-5 font-medium text-alarm">
          {problem}
        </p>
      )}
      <div className="mt-8 empty:hidden">
        <QueueStrip />
      </div>
    </div>
  );
}
