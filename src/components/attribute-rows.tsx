"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { AttributeField, Garment } from "@/lib/domain/garment";
import {
  CATEGORIES,
  COLOURS,
  FITS,
  FORMALITIES,
  PATTERNS,
  SEASONS,
  STYLE_TAGS,
  SUBCATEGORIES,
  WARMTHS,
} from "@/lib/domain/taxonomy";
import { needsCheck, type Draft } from "@/lib/ui/draft";
import { toggle } from "@/lib/ui/filter";
import { FIELD_LABELS, formatList, NOT_KNOWN, sentenceCase } from "@/lib/ui/labels";
import { SWATCHES } from "@/lib/ui/swatches";
import { Button } from "./button";
import { CheckIcon, ChevronDownIcon } from "./icons";
import { OptionButton, Swatch } from "./option-button";
import type { DraftState } from "./use-draft";

const MAX_SECONDARY_COLOURS = 5;
const MAX_TAGS = 10;
const PRODUCT_HINTS = {
  brand: "Leave it empty if there is none.",
  product: "The maker's name for it, such as Air Jordan 1 High.",
  colourway: "The name of the colours, such as Pine Green.",
};

/**
 * Attributes as a list of answers. Tapping one opens its choices in place, one at a time,
 * so checking a garment is a matter of reading and tapping, not filling in a form.
 */
export function AttributeRows({
  garment,
  state,
  fields,
  open,
  onOpenChange,
  showChecks = false,
}: {
  garment: Garment;
  state: DraftState;
  fields: readonly AttributeField[];
  open: AttributeField | null;
  onOpenChange: (field: AttributeField | null) => void;
  showChecks?: boolean;
}) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {fields.map((field) => (
        <AttributeRow
          key={field}
          field={field}
          state={state}
          doubtful={!state.touched(field) && needsCheck(garment, state.draft, field)}
          showChecks={showChecks}
          settled={showChecks && state.touched(field)}
          open={open === field}
          onToggle={() => onOpenChange(open === field ? null : field)}
          onDone={() => onOpenChange(null)}
        />
      ))}
    </ul>
  );
}

function AttributeRow({
  field,
  state,
  doubtful,
  showChecks,
  settled,
  open,
  onToggle,
  onDone,
}: {
  field: AttributeField;
  state: DraftState;
  doubtful: boolean;
  showChecks: boolean;
  settled: boolean;
  open: boolean;
  onToggle: () => void;
  onDone: () => void;
}) {
  const panelId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const value = state.draft[field];
  const known = Array.isArray(value) ? value.length > 0 : value !== null;

  // Closing removes the control that had focus, so focus goes back to the row.
  const finish = () => {
    onDone();
    button.current?.focus();
  };

  return (
    <li>
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className="flex min-h-13 w-full items-center gap-3 py-2 text-left hover:bg-line/25"
      >
        <span className="w-[6.75rem] shrink-0 text-[0.9375rem] text-muted">{FIELD_LABELS[field]}</span>
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5">
          <span className={`flex min-w-0 items-center gap-2 ${known ? "font-semibold" : "text-muted"}`}>
            {(field === "main_colour" || field === "secondary_colours") && <ColourDots value={value} />}
            <span className="min-w-0 break-words">{displayValue(field, state.draft, !doubtful)}</span>
          </span>
          {showChecks && doubtful && <span className="sr-only">Please check</span>}
        </span>
        {settled && <CheckIcon className="size-4 text-chalk" />}
        <ChevronDownIcon className={`size-4 text-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <div id={panelId} hidden={!open} className="pt-1 pb-4">
        {open && <Choices field={field} state={state} onDone={finish} />}
      </div>
    </li>
  );
}

function ColourDots({ value }: { value: Draft[AttributeField] }) {
  const colours = (Array.isArray(value) ? value : [value]).filter((colour) => colour !== null) as (keyof typeof SWATCHES)[];
  if (colours.length === 0) return null;
  return (
    <span className="flex gap-1">
      {colours.map((colour) => (
        <Swatch key={colour} colour={SWATCHES[colour]} />
      ))}
    </span>
  );
}

/** Names keep the spelling they came with. */
const AS_WRITTEN: readonly AttributeField[] = ["name", "brand", "product", "colourway"];

/** An empty list that the user or a sure AI left empty means "none". Any other gap is simply not known. */
function displayValue(field: AttributeField, draft: Draft, settled: boolean): string {
  const value = draft[field];
  if (Array.isArray(value)) return value.length === 0 && settled ? "None" : formatList(value);
  if (value === null) return NOT_KNOWN;
  return AS_WRITTEN.includes(field) ? value : sentenceCase(value);
}

/** The choices for one attribute, without the row around them. */
export function Choices({ field, state, onDone }: { field: AttributeField; state: DraftState; onDone: () => void }) {
  const { draft, set } = state;

  /** One answer, or none: picking it closes the row. */
  function single<F extends AttributeField>(name: F, options: readonly NonNullable<Draft[F]>[], allowUnknown = true) {
    const pick = (value: Draft[F]) => {
      set(name, value);
      onDone();
    };
    return (
      <Options label={FIELD_LABELS[name]}>
        {options.map((option) => (
          <OptionButton
            key={String(option)}
            chosen={draft[name] === option}
            swatch={name === "main_colour" ? SWATCHES[option as keyof typeof SWATCHES] : undefined}
            onClick={() => pick(option)}
          >
            {sentenceCase(String(option))}
          </OptionButton>
        ))}
        {allowUnknown && (
          <OptionButton chosen={draft[name] === null} onClick={() => pick(null as Draft[F])}>
            {NOT_KNOWN}
          </OptionButton>
        )}
      </Options>
    );
  }

  switch (field) {
    case "name":
      return <TextChoice label="Name" value={draft.name} maxLength={80} onSave={(value) => set("name", value)} onDone={onDone} />;
    case "material":
      return (
        <TextChoice
          label="Material"
          hint="The care label will say. Leave it empty if you do not know."
          value={draft.material}
          maxLength={40}
          onSave={(value) => set("material", value)}
          onDone={onDone}
        />
      );
    case "brand":
    case "product":
    case "colourway":
      return (
        <TextChoice
          label={FIELD_LABELS[field]}
          hint={PRODUCT_HINTS[field]}
          value={draft[field]}
          maxLength={field === "brand" ? 40 : 60}
          onSave={(value) => set(field, value)}
          onDone={onDone}
        />
      );
    case "category":
      return single("category", CATEGORIES, false);
    case "subcategory":
      return draft.category ? (
        single("subcategory", SUBCATEGORIES[draft.category])
      ) : (
        <p className="text-[0.9375rem] text-muted">Choose a category first.</p>
      );
    case "main_colour":
      return single("main_colour", COLOURS);
    case "pattern":
      return single("pattern", PATTERNS);
    case "fit":
      return single("fit", FITS);
    case "warmth":
      return single("warmth", WARMTHS);
    case "formality":
      return single("formality", FORMALITIES);
    case "secondary_colours":
      return (
        <Several
          label="Other colours"
          values={draft.secondary_colours}
          max={MAX_SECONDARY_COLOURS}
          onDone={onDone}
          options={COLOURS.filter((colour) => colour !== draft.main_colour).map((colour) => ({
            value: colour,
            swatch: SWATCHES[colour],
            pick: () => set("secondary_colours", toggle(draft.secondary_colours, colour)),
          }))}
        />
      );
    case "seasons":
      return (
        <Several
          label="Season"
          values={draft.seasons}
          onDone={onDone}
          options={SEASONS.map((season) => ({
            value: season,
            pick: () => set("seasons", toggle(draft.seasons, season)),
          }))}
        />
      );
    case "style_tags": {
      const own = draft.style_tags.filter((tag) => !(STYLE_TAGS as readonly string[]).includes(tag));
      return (
        <Several
          label="Style"
          values={draft.style_tags}
          max={MAX_TAGS}
          onDone={onDone}
          options={[...STYLE_TAGS, ...own].map((tag) => ({
            value: tag,
            pick: () => set("style_tags", toggle(draft.style_tags, tag)),
          }))}
          extra={
            draft.style_tags.length < MAX_TAGS && (
              <OwnTag onAdd={(tag) => !draft.style_tags.includes(tag) && set("style_tags", [...draft.style_tags, tag])} />
            )
          }
        />
      );
    }
  }
}

function Options({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {children}
    </div>
  );
}

function Several({
  label,
  values,
  max = Infinity,
  options,
  extra,
  onDone,
}: {
  label: string;
  values: readonly string[];
  max?: number;
  options: readonly { value: string; swatch?: string; pick: () => void }[];
  extra?: ReactNode;
  onDone: () => void;
}) {
  const full = values.length >= max;
  return (
    <>
      <Options label={label}>
        {options.map(({ value, swatch, pick }) => {
          const chosen = values.includes(value);
          return (
            <OptionButton key={value} chosen={chosen} swatch={swatch} onClick={() => (chosen || !full) && pick()}>
              {sentenceCase(value)}
            </OptionButton>
          );
        })}
      </Options>
      {full && (
        <p role="status" className="mt-2 text-sm text-muted">
          {max} is the most you can choose. Take one off to add another.
        </p>
      )}
      {extra}
      <Button look="secondary" className="mt-3 min-h-11" onClick={onDone}>
        Done
      </Button>
    </>
  );
}

const inputLook = "h-12 w-full min-w-0 rounded-md border border-control bg-raised px-3.5 text-base placeholder:text-muted";

function OwnTag({ onAdd }: { onAdd: (tag: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form
      className="mt-3 flex max-w-sm gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const tag = text.trim().toLowerCase();
        if (tag) onAdd(tag);
        setText("");
      }}
    >
      <input
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={30}
        aria-label="Your own style tag"
        placeholder="Your own tag"
        autoCapitalize="none"
        className={inputLook}
      />
      <Button type="submit" look="secondary" disabled={!text.trim()}>
        Add
      </Button>
    </form>
  );
}

function TextChoice({
  label,
  hint,
  value,
  maxLength,
  onSave,
  onDone,
}: {
  label: string;
  hint?: string;
  value: string | null;
  maxLength: number;
  onSave: (value: string | null) => void;
  onDone: () => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus({ preventScroll: true }), []);

  return (
    <form
      className="max-w-md"
      onSubmit={(event) => {
        event.preventDefault();
        onDone();
      }}
    >
      <div className="flex gap-2">
        <input
          ref={input}
          value={value ?? ""}
          onChange={(event) => onSave(event.target.value || null)}
          maxLength={maxLength}
          enterKeyHint="done"
          aria-label={label}
          aria-describedby={hint ? id : undefined}
          className={inputLook}
        />
        <Button type="submit" look="secondary">
          Done
        </Button>
      </div>
      {hint && (
        <p id={id} className="mt-2 text-sm text-muted">
          {hint}
        </p>
      )}
    </form>
  );
}
