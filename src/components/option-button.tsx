import type { ReactNode } from "react";

/** One choice among several. Square-cornered and full height, so a thumb can hit it. */
export function OptionButton({
  chosen,
  onClick,
  swatch,
  children,
  className = "",
}: {
  chosen: boolean;
  onClick: () => void;
  swatch?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={chosen}
      onClick={onClick}
      className={`inline-flex min-h-11 items-center gap-2 rounded-md border px-3.5 text-[0.9375rem] transition-colors ${
        chosen ? "border-ink bg-ink font-semibold text-page" : "border-control/60 hover:border-ink"
      } ${className}`}
    >
      {swatch && <Swatch colour={swatch} />}
      {children}
    </button>
  );
}

export function Swatch({ colour }: { colour: string }) {
  return (
    <span
      aria-hidden
      style={{ background: colour }}
      className="size-4 shrink-0 rounded-full ring-1 ring-[color-mix(in_srgb,currentColor_35%,transparent)]"
    />
  );
}
