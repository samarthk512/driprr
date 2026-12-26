"use client";

import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { IconButton } from "./button";
import { CloseIcon } from "./icons";

/**
 * A native modal dialog: the browser keeps focus inside, closes on Escape and hands focus back on close.
 * It is a sheet from the bottom on phones, and a panel (`side`) or a centred box on larger screens.
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
  placement = "centre",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  placement?: "centre" | "side";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !open) return;
    dialog.showModal();
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = "";
      dialog.close();
    };
  }, [open]);

  // Next keeps visited pages alive but hidden. A dialog must not be waiting there on the way back.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useLayoutEffect(() => () => close.current(), []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={`m-0 mt-auto max-h-[88dvh] w-full max-w-none overscroll-contain rounded-t-xl bg-raised text-ink shadow-2xl backdrop:bg-black/45 ${
        placement === "side"
          ? "sm:ml-auto sm:h-dvh sm:max-h-none sm:w-[26rem] sm:rounded-none"
          : "sm:m-auto sm:w-[26rem] sm:rounded-xl"
      }`}
    >
      {open && (
        <div className="flex max-h-[88dvh] flex-col sm:max-h-dvh">
          <div className="flex items-center justify-between gap-4 pt-3 pr-3 pl-5">
            <h2 id={titleId} className="type-wide text-xl">
              {title}
            </h2>
            <IconButton label="Close" onClick={onClose}>
              <CloseIcon />
            </IconButton>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-2 pb-5">{children}</div>
          {footer && <div className="pb-safe flex gap-3 border-t border-line px-5 pt-3">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}
