import type { ReactNode } from "react";

const TONES = { plain: "bg-line/45 text-ink", chalk: "bg-chalk-wash text-ink", alarm: "bg-alarm-wash text-ink" } as const;

export function Notice({
  tone = "plain",
  title,
  children,
  action,
  live,
}: {
  tone?: keyof typeof TONES;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  /** `alert` interrupts a screen reader, `status` waits its turn. */
  live?: "alert" | "status";
}) {
  return (
    <div role={live} className={`flex flex-wrap items-center gap-x-4 gap-y-3 rounded-md px-4 py-3.5 ${TONES[tone]}`}>
      <div className="min-w-[60%] flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? "mt-0.5 text-[0.9375rem]" : "text-[0.9375rem]"}>{children}</div>}
      </div>
      {action}
    </div>
  );
}
