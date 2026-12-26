"use client";

import { useState } from "react";
import { failureCopy } from "@/lib/ui/failures";
import { useApp } from "./app-provider";
import { BackLink } from "./back-link";
import { Button } from "./button";
import { Notice } from "./notice";

export function Consent() {
  const { giveConsent } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function agree() {
    setBusy(true);
    setError(null);
    try {
      await giveConsent();
    } catch (cause) {
      setError(failureCopy(cause));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg pb-16">
      <BackLink>Not now</BackLink>
      <h1 className="type-wide mt-4 text-[1.75rem]">Before you add photos</h1>
      <div className="mt-5 space-y-4 text-[1.0625rem] leading-relaxed">
        <p>
          Each photo is sent to <strong>Google Gemini</strong>, an AI service, which works out the type, colour and style.
        </p>
        <p>
          To word the reason for an outfit, Gemini also gets the names of your clothes, the day&rsquo;s weather numbers and
          the occasion, but not your city.
        </p>
        <p>
          This app uses Google&rsquo;s <strong>free plan</strong>. Under that plan Google may use what it receives to improve
          its products, and people may review it.
        </p>
        <p>
          So photograph <strong>clothes only</strong>. Keep people, documents and anything private out of the picture.
        </p>
        <p className="text-muted">
          Your wardrobe is private to your account and you can delete any item. Deleting it here does not recall what was
          already sent to Google.
        </p>
      </div>
      {error && (
        <div className="mt-6">
          <Notice tone="alarm" live="alert">
            {error}
          </Notice>
        </div>
      )}
      <Button className="mt-8 w-full sm:w-auto" busy={busy} onClick={agree}>
        I agree
      </Button>
    </div>
  );
}
