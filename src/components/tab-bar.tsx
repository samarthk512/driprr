"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookmarkIcon, HangerIcon, TodayIcon } from "./icons";

const PLACES = [
  { href: "/", label: "Today", Icon: TodayIcon },
  { href: "/wardrobe", label: "Wardrobe", Icon: HangerIcon },
  { href: "/outfits", label: "Outfits", Icon: BookmarkIcon },
] as const;

const isIn = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));

/** The three main pages, under the thumb. Pages with one task to finish have the bottom edge to themselves. */
export function TabBar() {
  const path = usePathname();
  if (!PLACES.some(({ href }) => href === path) && path !== "/settings") return null;
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-3 border-t border-line bg-page pb-[env(safe-area-inset-bottom)] sm:hidden"
    >
      {PLACES.map(({ href, label, Icon }) => {
        const here = isIn(path, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={here ? "page" : undefined}
            className={`flex h-14 flex-col items-center justify-center gap-0.5 text-xs focus-visible:-outline-offset-4 ${
              here ? "font-semibold text-ink" : "font-medium text-muted"
            }`}
          >
            <Icon className="size-6" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

/** The same places in the header of larger screens. */
export function HeaderNav() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="ml-4 flex gap-1 max-sm:hidden lg:ml-8">
      {PLACES.map(({ href, label }) => {
        const here = isIn(path, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={here ? "page" : undefined}
            className={`inline-flex min-h-11 items-center rounded-md px-3 text-[0.9375rem] hover:bg-line/50 ${
              here ? "font-semibold text-ink underline decoration-2 underline-offset-8" : "font-medium text-muted"
            }`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
