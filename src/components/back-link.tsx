import Link from "next/link";
import { BackIcon } from "./icons";

export function BackLink({ children = "Your clothes", href = "/wardrobe" }: { children?: string; href?: "/wardrobe" | "/outfits" | "/" }) {
  return (
    <Link
      href={href}
      className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-md px-2 text-[0.9375rem] font-medium text-muted hover:text-ink"
    >
      <BackIcon />
      {children}
    </Link>
  );
}
