"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Garment } from "@/lib/domain/garment";
import type { Outfit, Slot } from "@/lib/domain/outfit";
import { clampStage, layOut, pieceAt, STAGE_HEIGHT, USUAL_ASPECT, type Box, type Piece } from "@/lib/ui/outfit-layout";
import { outfitInWords } from "@/lib/ui/outfit-text";
import { useApp } from "./app-provider";
import { HangerIcon } from "./icons";

type Items = Outfit["items"];

/** Garments cut from their photo and laid on each other. The line in the colour of the ground keeps dark from dark. */
const CUT_EDGE = "[filter:drop-shadow(0_0_1px_var(--ground))_drop-shadow(0_0_1px_var(--ground))_drop-shadow(0_3px_5px_rgb(0_0_0/.2))]";

/** After this the clothes that have arrived are shown without the ones that have not. */
const PATIENCE_MS = 4_000;
const BROKEN = 0;

const pictureOf = (garment: Garment) => garment.cutout_url ?? garment.original_url;

/**
 * The outfit as it would lie on a bed. The clothes appear together once their pictures are in, because their shapes
 * decide the arrangement. When one garment changes, the old picture stays until the new one is ready.
 */
export function OutfitStage({
  items,
  onPick,
  size = "stage",
  className = "",
}: {
  items: Items;
  /** A shortcut for pointers. Every page that uses it also has a list of the clothes with real buttons. */
  onPick?: (slot: Slot) => void;
  size?: "stage" | "card";
  className?: string;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const [near, setNear] = useState(false);
  const [hovered, setHovered] = useState<Slot | null>(null);
  const aspects = useAspects(items, near);

  const loaded = items.every(({ garment }) => {
    const src = pictureOf(garment);
    return !src || aspects.has(src);
  });
  const [shown, setShown] = useState<Items | null>(null);
  if (loaded && near && shown !== items) setShown(items);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const sizes = new ResizeObserver(() => {
      if (element.clientWidth > 0) setBox({ width: element.clientWidth, height: element.clientHeight });
    });
    const sight = new IntersectionObserver(([entry]) => entry?.isIntersecting && setNear(true), { rootMargin: "400px" });
    sizes.observe(element);
    sight.observe(element);
    return () => {
      sizes.disconnect();
      sight.disconnect();
    };
  }, []);

  const placed = useMemo(() => {
    if (!box || !shown) return null;
    const pieces = shown.map(({ slot, garment }): Piece => {
      const src = pictureOf(garment);
      const aspect = src ? (aspects.get(src) ?? BROKEN) : BROKEN;
      return {
        slot,
        subcategory: garment.subcategory,
        aspect: aspect === BROKEN ? USUAL_ASPECT[slot] : aspect,
        cutout: garment.cutout_url !== null && aspect !== BROKEN,
      };
    });
    return { ...frame(box), boxes: layOut(pieces, (box.width / box.height) * STAGE_HEIGHT) };
  }, [box, shown, aspects]);

  function slotUnder(event: { clientX: number; clientY: number }): Slot | null {
    const edge = stage.current?.getBoundingClientRect();
    if (!edge || !placed) return null;
    const x = (event.clientX - edge.left - placed.left) / placed.scale;
    const y = (event.clientY - edge.top - placed.top) / placed.scale;
    return pieceAt(placed.boxes, x, y);
  }

  return (
    <div
      ref={stage}
      role="img"
      aria-label={outfitInWords({ items }) || "Nothing left of this outfit"}
      onClick={
        onPick &&
        ((event) => {
          const slot = slotUnder(event);
          if (slot) onPick(slot);
        })
      }
      onPointerMove={onPick && ((event) => event.pointerType === "mouse" && setHovered(slotUnder(event)))}
      onPointerLeave={onPick && (() => setHovered(null))}
      className={`relative overflow-hidden bg-ground ${size === "stage" ? "rounded-md" : "rounded-sm"} ${hovered ? "cursor-pointer" : ""} ${className}`}
    >
      {items.length === 0 ? (
        <span className="absolute inset-0 flex items-center justify-center text-ground-ink/60">
          <HangerIcon className="size-10" />
        </span>
      ) : placed && shown ? (
        shown.map(({ slot, garment }) => {
          const at = placed.boxes.find((candidate) => candidate.slot === slot)!;
          return (
            <PieceImage
              key={slot}
              garment={garment}
              broken={aspects.get(pictureOf(garment) ?? "") === BROKEN || !pictureOf(garment)}
              lifted={hovered === slot}
              small={size === "card"}
              style={{
                left: placed.left + at.x * placed.scale,
                top: placed.top + at.y * placed.scale,
                width: at.width * placed.scale,
                height: at.height * placed.scale,
                zIndex: at.z,
              }}
            />
          );
        })
      ) : null}
    </div>
  );
}

/** How the 128 units of the arrangement map onto the pixels of the stage. */
function frame({ width, height }: { width: number; height: number }) {
  const units = clampStage((width / height) * STAGE_HEIGHT);
  const scale = Math.min(height / STAGE_HEIGHT, width / units);
  return { scale, left: (width - units * scale) / 2, top: (height - STAGE_HEIGHT * scale) / 2 };
}

function PieceImage({
  garment,
  broken,
  lifted,
  small,
  style,
}: {
  garment: Garment;
  broken: boolean;
  lifted: boolean;
  small: boolean;
  style: React.CSSProperties;
}) {
  const src = pictureOf(garment);
  const move = `absolute animate-[fade-in_220ms_ease-out] transition-[left,top,width,height,translate] duration-300 ${lifted ? "-translate-y-1" : ""}`;
  // A photo with its background lies there as a print, so it looks meant and not like a cutout that went wrong.
  const print = small
    ? "rounded-[2px] [--print:#fff] dark:[--print:#dce0e1] shadow-[0_0_0_1.5px_var(--print),0_2px_5px_rgb(0_0_0/.2)]"
    : "rounded-[3px] [--print:#fff] dark:[--print:#dce0e1] shadow-[0_0_0_3px_var(--print),0_4px_12px_rgb(0_0_0/.22)]";
  if (broken || !src) {
    return (
      <span style={style} className={`${move} ${print} flex items-center justify-center bg-ground text-ground-ink/60`}>
        <HangerIcon className={small ? "size-5" : "size-8"} />
      </span>
    );
  }
  return (
    // A plain <img> for the same reason as in GarmentImage. The stage describes the outfit as a whole.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={src}
      src={src}
      alt=""
      draggable={false}
      style={style}
      className={`${move} max-w-none select-none ${garment.cutout_url ? `object-contain ${small ? "" : CUT_EDGE}` : `object-cover ${print}`}`}
    />
  );
}

/** Loads the pictures ahead of showing them, to learn their shapes. */
function useAspects(items: Items, near: boolean): ReadonlyMap<string, number> {
  const { refreshImages } = useApp();
  const [aspects, setAspects] = useState<ReadonlyMap<string, number>>(() => new Map());

  const asked = useRef(new Set<string>());

  useEffect(() => {
    if (!near) return;
    const wanted = items.flatMap(({ garment }) => pictureOf(garment) ?? []).filter((src) => !asked.current.has(src));
    if (wanted.length === 0) return;
    const learn = (entries: [string, number][]) =>
      // A picture that arrives late still counts. One that has already been seen is not forgotten.
      setAspects((current) => new Map([...current, ...entries.filter(([src]) => !current.get(src))]));
    for (const src of wanted) {
      asked.current.add(src);
      const image = new Image();
      image.onload = () => learn([[src, image.naturalWidth / image.naturalHeight || BROKEN]]);
      image.onerror = () => {
        learn([[src, BROKEN]]);
        refreshImages();
      };
      image.src = src;
    }
    setTimeout(() => learn(wanted.map((src) => [src, BROKEN])), PATIENCE_MS);
  }, [items, near, refreshImages]);

  return aspects;
}

const USUAL_OUTFIT: Piece[] = (["base", "outerwear", "bottom", "footwear"] as const).map((slot) => ({
  slot,
  subcategory: null,
  aspect: USUAL_ASPECT[slot],
  cutout: true,
}));
const USUAL_BOXES: Box[] = layOut(USUAL_OUTFIT, 100);

/** The loading state: the same ground with the places of the clothes marked. */
export function OutfitStageSkeleton({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden className={`flex justify-center overflow-hidden rounded-md bg-line/60 ${className}`}>
      <div className="relative h-full" style={{ aspectRatio: `100 / ${STAGE_HEIGHT}` }}>
        {USUAL_BOXES.map((box) => (
          <span
            key={box.slot}
            className="absolute animate-pulse rounded-md bg-control/20"
            style={{
              left: `${box.x}%`,
              top: `${(box.y / STAGE_HEIGHT) * 100}%`,
              width: `${box.width}%`,
              height: `${(box.height / STAGE_HEIGHT) * 100}%`,
            }}
          />
        ))}
      </div>
    </div>
  );
}
