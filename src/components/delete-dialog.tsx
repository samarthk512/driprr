"use client";

import { useState } from "react";
import type { Garment } from "@/lib/domain/garment";
import { failureCopy } from "@/lib/ui/failures";
import { useApp } from "./app-provider";
import { Button } from "./button";
import { Dialog } from "./dialog";
import { Notice } from "./notice";

export function DeleteDialog({
  garment,
  open,
  onClose,
  onDeleted,
}: {
  garment: Garment;
  open: boolean;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const app = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setError(null);
    onClose();
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await app.deleteGarment(garment.id);
      onClose();
      app.say("Deleted");
      onDeleted?.();
    } catch (cause) {
      setError(failureCopy(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Delete this item?"
      footer={
        <>
          <Button look="secondary" className="flex-1" onClick={close}>
            Keep it
          </Button>
          <Button look="danger" className="flex-1" busy={busy} onClick={remove}>
            Delete
          </Button>
        </>
      }
    >
      <p>
        {garment.name ? <strong>{garment.name}</strong> : "This item"} and its photos will be removed for good. To put it away
        and keep it, archive it instead.
      </p>
      {error && (
        <div className="mt-4">
          <Notice tone="alarm" live="alert">
            {error}
          </Notice>
        </div>
      )}
    </Dialog>
  );
}
