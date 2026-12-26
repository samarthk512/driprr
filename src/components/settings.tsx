"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { Place } from "@/lib/domain/outfit";
import { api } from "@/lib/ui/api";
import { failureCopy } from "@/lib/ui/failures";
import { placeText } from "@/lib/ui/outfit-text";
import { useApp } from "./app-provider";
import { BackLink } from "./back-link";
import { Button } from "./button";
import { CityPicker } from "./city-picker";
import { Dialog } from "./dialog";
import { Notice } from "./notice";

export function Settings() {
  return (
    <div className="mx-auto max-w-2xl pb-28 sm:pb-16">
      <BackLink href="/">Today</BackLink>
      <h1 className="type-wide mt-2 text-[1.75rem]">Settings</h1>
      <City />
      <Taste />
      <Section title="What is stored">
        <p className="text-muted">
          Your photos and the details of your clothes, the outfits you were shown, saved or wore, your feedback, and your city.
          Only your account can see them.
        </p>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8 border-t border-line pt-6">
      <h2 className="mb-2 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

type CityState = { status: "loading" } | { status: "error"; error: string } | { status: "ready"; place: Place | null };

function City() {
  const app = useApp();
  const [state, setState] = useState<CityState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [changing, setChanging] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api.getPlace().then(
      (place) => live && setState({ status: "ready", place }),
      (cause: unknown) => live && setState({ status: "error", error: failureCopy(cause) }),
    );
    return () => {
      live = false;
    };
  }, [attempt]);

  async function remove() {
    setRemoving(true);
    setError(null);
    try {
      await api.removePlace();
      setState({ status: "ready", place: null });
      app.say("City removed");
    } catch (cause) {
      setError(failureCopy(cause));
    }
    setRemoving(false);
  }

  return (
    <Section title="City">
      <p className="text-muted">
        Used for the forecast, so outfits suit the weather. Its position is rounded to about 10 km, and your device&rsquo;s
        location is never asked for.
      </p>
      <div className="mt-4">
        {state.status === "loading" && <div aria-hidden className="h-12 w-56 animate-pulse rounded-md bg-line/60" />}
        {state.status === "error" && (
          <Notice
            tone="alarm"
            live="alert"
            action={
              <Button
                look="secondary"
                className="min-h-11"
                onClick={() => {
                  setState({ status: "loading" });
                  setAttempt(attempt + 1);
                }}
              >
                Try again
              </Button>
            }
          >
            {state.error}
          </Notice>
        )}
        {state.status === "ready" && state.place && !changing && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <p className="min-w-0 flex-1 font-medium">{placeText(state.place)}</p>
            <div className="flex gap-1">
              <Button look="quiet" onClick={() => setChanging(true)}>
                Change
              </Button>
              <Button look="quietDanger" busy={removing} onClick={remove}>
                Remove
              </Button>
            </div>
          </div>
        )}
        {state.status === "ready" && (!state.place || changing) && (
          <>
            <CityPicker
              onPicked={(place) => {
                setState({ status: "ready", place });
                setChanging(false);
                app.say(`City set to ${place.name}`);
              }}
            />
            {changing && (
              <Button look="quiet" className="mt-2 -ml-3" onClick={() => setChanging(false)}>
                Keep {state.place?.name}
              </Button>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="mt-3 font-medium text-alarm">
            {error}
          </p>
        )}
      </div>
    </Section>
  );
}

function Taste() {
  const app = useApp();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setAsking(false);
    setError(null);
  }

  async function forget() {
    setBusy(true);
    setError(null);
    try {
      await api.forgetFeedback();
      app.outfits.forgetLikes();
      close();
      app.say("Forgotten");
    } catch (cause) {
      setError(failureCopy(cause));
    }
    setBusy(false);
  }

  return (
    <Section title="Your taste">
      <p className="text-muted">
        When you say an outfit was too warm, too smart or just right, the next ones lean that way a little. It fades with time.
      </p>
      <Button look="secondary" className="mt-4 h-auto min-h-12 py-2.5 text-left" onClick={() => setAsking(true)}>
        Forget what you&rsquo;ve learned about my taste
      </Button>
      <Dialog
        open={asking}
        onClose={close}
        title="Forget your taste?"
        footer={
          <>
            <Button look="secondary" className="flex-1" onClick={close}>
              Keep it
            </Button>
            <Button look="danger" className="flex-1" busy={busy} onClick={forget}>
              Forget
            </Button>
          </>
        }
      >
        <p>
          All the feedback you gave is deleted for good. Your clothes, your saved outfits and what you wore stay as they are.
        </p>
        {error && (
          <div className="mt-4">
            <Notice tone="alarm" live="alert">
              {error}
            </Notice>
          </div>
        )}
      </Dialog>
    </Section>
  );
}
