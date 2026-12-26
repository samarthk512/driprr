"use client";

import { useEffect } from "react";
import { useApp, useToast } from "./app-provider";

const SHOWN_MS = 4_000;
/** Long enough to read it, change your mind and reach for it. */
const SHOWN_WITH_UNDO_MS = 9_000;

/** Short confirmations. Errors are shown where they happened instead, and stay there. */
export function Toaster() {
  const { toast: store } = useApp();
  const toast = useToast();

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => store.set(null), toast.undo ? SHOWN_WITH_UNDO_MS : SHOWN_MS);
    return () => clearTimeout(timer);
  }, [toast, store]);

  return (
    <div role="status" className="pointer-events-none fixed inset-x-4 bottom-[calc(8.75rem+env(safe-area-inset-bottom))] z-40 flex justify-center sm:bottom-8">
      {toast && (
        <p key={toast.id} className="flex min-h-12 items-center rounded-md bg-ink px-4 text-[0.9375rem] font-medium text-page shadow-lg">
          {toast.text}
          {toast.undo && (
            <button
              type="button"
              className="pointer-events-auto -mr-4 ml-1 min-h-12 px-4 font-semibold underline underline-offset-4 focus-visible:-outline-offset-4 focus-visible:outline-page"
              onClick={() => {
                store.set(null);
                toast.undo?.run();
              }}
            >
              {toast.undo.label}
            </button>
          )}
        </p>
      )}
    </div>
  );
}
