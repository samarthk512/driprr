"use client";

import { useState } from "react";
import type { AttributeField, Garment } from "@/lib/domain/garment";
import { changedFields, draftFrom, isChanged, missingRequired, setField, type Draft } from "@/lib/ui/draft";

/**
 * The user's edits, laid over the saved garment. Fields they did not touch keep following the server,
 * so a tagging result or cutout that arrives mid-edit neither gets lost nor overwrites their work.
 */
export function useDraft(garment: Garment) {
  const [edits, setEdits] = useState<Partial<Draft>>({});
  const draft: Draft = { ...draftFrom(garment), ...edits };

  return {
    draft,
    patch: changedFields(garment, draft),
    changed: isChanged(garment, draft),
    missing: missingRequired(draft),
    /** Picked by the user, even if they picked what was there already. */
    touched: (field: AttributeField) => field in edits,
    set<F extends AttributeField>(field: F, value: Draft[F]) {
      const next = setField(draft, field, value);
      setEdits({
        ...edits,
        [field]: value,
        ...(next.subcategory !== draft.subcategory ? { subcategory: next.subcategory } : null),
      });
    },
    reset: () => setEdits({}),
  };
}

export type DraftState = ReturnType<typeof useDraft>;
