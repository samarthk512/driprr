"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import { supabaseEnv } from "@/lib/supabase/env";
import { safeNextPath } from "@/lib/supabase/redirect";
import { emailLinkErrorCopy, SIGN_IN_ERRORS, signInErrorCopy } from "@/lib/ui/sign-in";
import { Button } from "./button";
import { GoogleMark } from "./google-mark";
import { Notice } from "./notice";
import { useSecondsUntil } from "./queue-strip";

/** Supabase refuses a second link to the same address within a minute. */
const RESEND_AFTER_MS = 60_000;

async function googleIsOn(): Promise<boolean> {
  try {
    const { url, key } = supabaseEnv();
    const response = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } });
    return response.ok && (await response.json()).external?.google === true;
  } catch {
    return false;
  }
}

export function SignInForm() {
  const params = useSearchParams();
  const next = safeNextPath(params.get("next"));
  const [error, setError] = useState(() => signInErrorCopy(params.get("error")));
  const [email, setEmail] = useState("");
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [busy, setBusy] = useState<"google" | "email" | null>(null);
  const [google, setGoogle] = useState(false);

  // Supabase shows a bare error page for a provider that is off, so the button waits for it to be switched on.
  useEffect(() => {
    let live = true;
    void googleIsOn().then((on) => live && setGoogle(on));
    return () => {
      live = false;
    };
  }, []);

  const returnTo = (path: "/auth/callback" | "/auth/confirm") =>
    `${window.location.origin}${path}?next=${encodeURIComponent(next)}`;

  async function withGoogle() {
    setBusy("google");
    setError(null);
    const { error: failure } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: returnTo("/auth/callback") },
    });
    // On success the browser is already on its way to Google.
    if (failure) {
      setError(SIGN_IN_ERRORS.sign_in_failed);
      setBusy(null);
    }
  }

  async function sendLink() {
    setBusy("email");
    setError(null);
    const { error: failure } = await createClient().auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { emailRedirectTo: returnTo("/auth/confirm") },
    });
    if (failure) setError(emailLinkErrorCopy(failure));
    else setSentAt(Date.now());
    setBusy(null);
  }

  const problem = error && (
    <Notice tone="alarm" live="alert">
      {error}
    </Notice>
  );

  if (sentAt !== null) {
    return (
      <LinkSent
        email={email.trim()}
        resendAt={sentAt + RESEND_AFTER_MS}
        busy={busy === "email"}
        problem={problem}
        onResend={() => void sendLink()}
        onChangeAddress={() => {
          setSentAt(null);
          setError(null);
        }}
      />
    );
  }

  return (
    <div className="mt-8">
      {problem && <div className="mb-5">{problem}</div>}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (busy === null) void sendLink();
        }}
      >
        <label htmlFor="email" className="mb-1.5 block font-semibold">
          Email address
        </label>
        <input
          id="email"
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="h-12 w-full rounded-md border border-control bg-raised px-3.5 text-base"
        />
        <Button type="submit" className="mt-3 w-full" busy={busy === "email"}>
          Email me a link
        </Button>
      </form>
      {google && (
        <>
          <div className="my-6 flex items-center gap-4 text-sm text-muted">
            <span className="h-px flex-1 bg-line" />
            or
            <span className="h-px flex-1 bg-line" />
          </div>
          <Button look="secondary" className="w-full" busy={busy === "google"} onClick={withGoogle}>
            <GoogleMark />
            Continue with Google
          </Button>
        </>
      )}
      <p className="mt-6 text-sm text-muted">Invite-only for now. Use the address that was invited.</p>
    </div>
  );
}

function LinkSent({
  email,
  resendAt,
  busy,
  problem,
  onResend,
  onChangeAddress,
}: {
  email: string;
  resendAt: number;
  busy: boolean;
  problem: ReactNode;
  onResend: () => void;
  onChangeAddress: () => void;
}) {
  const seconds = useSecondsUntil(resendAt);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  return (
    <div className="mt-8">
      <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold outline-none">
        Check your email
      </h2>
      <p className="mt-2">
        A sign-in link is on its way to <strong className="[overflow-wrap:anywhere]">{email}</strong>. Open it on this device, in this browser.
      </p>
      <p className="mt-2 text-muted">Nothing after a minute? Look in your junk folder.</p>
      {problem && <div className="mt-5">{problem}</div>}
      <div className="mt-6 flex flex-col gap-2">
        <Button look="secondary" disabled={seconds > 0} busy={busy} onClick={onResend}>
          {seconds > 0 ? `Send again in ${seconds} s` : "Send again"}
        </Button>
        <Button look="quiet" onClick={onChangeAddress}>
          Use another address
        </Button>
      </div>
    </div>
  );
}
