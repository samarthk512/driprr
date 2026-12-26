"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { APP_NAME } from "@/lib/ui/app-name";
import { AccountMenu } from "./account-menu";
import { LinkButton } from "./button";
import { PlusIcon } from "./icons";
import { HeaderNav } from "./tab-bar";

export function AppHeader() {
  return (
    <header className="mx-auto flex h-14 w-full max-w-[1400px] items-center gap-2 px-4 sm:h-16 sm:px-6 lg:px-10">
      <Link href="/" className="type-wide -ml-2 inline-flex min-h-11 items-center px-2 text-lg">
        {APP_NAME}
      </Link>
      <Suspense fallback={null}>
        <HeaderNav />
      </Suspense>
      <div className="ml-auto flex items-center gap-2">
        {/* The path of an item page is only known per request, so this waits without holding up the page. */}
        <Suspense fallback={null}>
          <AddPhotosLink />
        </Suspense>
        <AccountMenu />
      </div>
    </header>
  );
}

/** Phones have this button at the bottom of the wardrobe instead, within reach of a thumb. */
function AddPhotosLink() {
  if (usePathname() === "/wardrobe/add") return null;
  return (
    <div className="max-sm:hidden">
      <LinkButton href="/wardrobe/add" className="min-h-11">
        <PlusIcon />
        Add photos
      </LinkButton>
    </div>
  );
}
