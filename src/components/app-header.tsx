"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { APP_NAME } from "@/lib/ui/app-name";
import { AccountMenu } from "./account-menu";
import { LinkButton } from "./button";
import { PlusIcon } from "./icons";

export function AppHeader() {
  const pathname = usePathname();
  return (
    <header className="mx-auto flex h-14 w-full max-w-[1400px] items-center gap-2 px-4 sm:h-16 sm:px-6 lg:px-10">
      <Link href="/wardrobe" className="type-wide -ml-2 inline-flex min-h-11 items-center px-2 text-lg">
        {APP_NAME}
      </Link>
      <div className="ml-auto flex items-center gap-2">
        {pathname !== "/wardrobe/add" && (
          <LinkButton href="/wardrobe/add" className="hidden min-h-11 sm:inline-flex">
            <PlusIcon />
            Add photos
          </LinkButton>
        )}
        <AccountMenu />
      </div>
    </header>
  );
}
