"use client";

import { useId, useLayoutEffect, useRef } from "react";
import { useAccount } from "./app-provider";
import { Button, LinkButton } from "./button";

export function AccountMenu() {
  const { email } = useAccount();
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const menu = ref.current;
    return () => menu?.hidePopover();
  }, []);

  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        aria-label="Account"
        className="-mr-1 inline-flex size-11 items-center justify-center rounded-full"
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-ground text-sm font-semibold text-ground-ink">
          {email?.charAt(0).toUpperCase() ?? ""}
        </span>
      </button>
      <div
        ref={ref}
        id={id}
        popover="auto"
        style={{ right: "max(1rem, calc((100vw - 1400px) / 2 + 2.5rem))" }}
        className="top-14 left-auto m-0 w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-line bg-raised p-4 text-ink shadow-xl sm:top-16"
      >
        <p className="text-sm text-muted">Signed in as</p>
        <p className="mt-0.5 font-semibold break-all">{email ?? "Loading"}</p>
        <LinkButton href="/settings" look="quiet" className="mt-3 -ml-3" onClick={() => ref.current?.hidePopover()}>
          Settings
        </LinkButton>
        <form action="/auth/sign-out" method="post" className="mt-2">
          <Button type="submit" look="secondary" className="w-full">
            Sign out
          </Button>
        </form>
      </div>
    </>
  );
}
