"use client";

import { useEffect } from "react";
import { useApp, useToast } from "./app-provider";

const SHOWN_MS = 4_000;

/** Short confirmations. Errors are shown where they happened instead, and stay there. */
export function Toaster() {
  const { toast: store } = useApp();
  const toast = useToast();

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => store.set(null), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [toast, store]);

  return (
    <div role="status" className="pointer-events-none fixed inset-x-4 bottom-24 z-40 flex justify-center">
      {toast && (
        <p key={toast.id} className="rounded-md bg-ink px-4 py-3 text-[0.9375rem] font-medium text-page shadow-lg">
          {toast.text}
        </p>
      )}
    </div>
  );
}
