import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Spinner } from "./icons";

const LOOKS = {
  primary: "bg-ink text-page hover:opacity-90 px-5",
  secondary: "border border-control bg-transparent text-ink hover:border-ink px-5",
  quiet: "text-ink hover:bg-line/50 px-3",
  quietDanger: "text-alarm hover:bg-alarm-wash px-3",
  danger: "bg-alarm text-page hover:opacity-90 px-5",
} as const;

type Look = keyof typeof LOOKS;

const shape =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-md text-base font-semibold transition-[opacity,background-color,border-color] select-none";

export function Button({
  look = "primary",
  busy = false,
  className = "",
  children,
  ...rest
}: ComponentProps<"button"> & { look?: Look; busy?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      {...rest}
      // Stays focusable while busy, so keyboard and screen reader users keep their place.
      aria-disabled={busy || undefined}
      onClick={busy ? (event) => event.preventDefault() : rest.onClick}
      className={`${shape} ${LOOKS[look]} disabled:opacity-45 ${busy ? "opacity-70" : ""} ${className}`}
    >
      {busy && <Spinner />}
      {children}
    </button>
  );
}

export function LinkButton({
  look = "primary",
  className = "",
  ...rest
}: ComponentProps<typeof Link> & { look?: Look }) {
  return <Link {...rest} className={`${shape} ${LOOKS[look]} ${className}`} />;
}

export function IconButton({
  label,
  className = "",
  ...rest
}: Omit<ComponentProps<"button">, "aria-label"> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      {...rest}
      className={`inline-flex size-11 shrink-0 items-center justify-center rounded-md text-ink hover:bg-line/50 ${className}`}
    />
  );
}
