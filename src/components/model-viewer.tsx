"use client";

import { useEffect, useRef, useState, type DetailedHTMLProps, type HTMLAttributes, type ReactNode } from "react";
import { Spinner } from "./icons";

declare module "react" {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- the only way to describe a custom element to React
  namespace JSX {
    interface IntrinsicElements {
      "model-viewer": DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & Record<string, unknown>;
    }
  }
}

/**
 * A 3D model to turn with a finger or the arrow keys. The viewer is large, so it loads only when needed.
 * `placeholder` stays visible until the model is.
 */
export function ModelViewer({
  url,
  label,
  placeholder,
  className = "",
}: {
  url: string;
  label: string;
  placeholder: ReactNode;
  className?: string;
}) {
  const viewer = useRef<HTMLElement>(null);
  const [state, setState] = useState<"loading" | "shown" | "failed">("loading");

  useEffect(() => {
    const element = viewer.current;
    if (!element) return;
    const shown = () => setState("shown");
    const failed = () => setState("failed");
    element.addEventListener("load", shown);
    element.addEventListener("error", failed);
    import("@google/model-viewer").catch(failed);
    return () => {
      element.removeEventListener("load", shown);
      element.removeEventListener("error", failed);
    };
  }, []);

  return (
    <div className={`relative overflow-hidden rounded-md bg-ground ${className}`}>
      <model-viewer
        ref={viewer}
        src={url}
        alt={`3D model of ${label}`}
        camera-controls=""
        touch-action="pan-y"
        shadow-intensity="0.8"
        environment-image="neutral"
        camera-orbit="28deg 80deg auto"
        style={{ width: "100%", height: "100%", backgroundColor: "transparent" }}
      />
      {state !== "shown" && (
        <div className="absolute inset-0">
          {placeholder}
          <StageNote>
            {state === "loading" ? (
              <>
                <Spinner /> Loading 3D
              </>
            ) : (
              "3D could not be shown"
            )}
          </StageNote>
        </div>
      )}
    </div>
  );
}

/** A line of status on top of the picture. */
export function StageNote({ children }: { children: ReactNode }) {
  return (
    <p
      role="status"
      className="absolute bottom-2 left-2 flex min-h-11 items-center gap-2 rounded-md bg-page px-3.5 text-sm font-medium text-ink shadow-sm"
    >
      {children}
    </p>
  );
}
