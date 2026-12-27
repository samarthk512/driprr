import type { ReactNode } from "react";

/** One stroke weight, one grid. Always decorative: the control around an icon carries the label. */
function icon(paths: ReactNode) {
  return function Icon({ className = "size-5" }: { className?: string }) {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
        className={`shrink-0 ${className}`}
      >
        {paths}
      </svg>
    );
  };
}

export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />);
export const CloseIcon = icon(<path d="m6 6 12 12M18 6 6 18" />);
export const CheckIcon = icon(<path d="m5 12.5 4.5 4.5L19 7.5" />);
export const SearchIcon = icon(<path d="M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 20 20" />);
export const FilterIcon = icon(<path d="M4 8h9M17 8h3M4 16h3M11 16h9M15 10.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4ZM9 18.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4Z" />);
export const ChevronRightIcon = icon(<path d="m9.5 5.5 6.5 6.5-6.5 6.5" />);
export const ChevronDownIcon = icon(<path d="m5.5 9.5 6.5 6.5 6.5-6.5" />);
export const ChevronLeftIcon = icon(<path d="m14.5 5.5-6.5 6.5 6.5 6.5" />);
export const BackIcon = icon(<path d="M20 12H4.5M11 5.5 4.5 12l6.5 6.5" />);
export const TrashIcon = icon(<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10.2 11v5M13.8 11v5" />);
export const RedoIcon = icon(<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9M19.5 4.5V9H15" />);
export const CameraIcon = icon(<path d="M4 8h3.5l1.5-2.5h6L16.5 8H20v11H4ZM12 16.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z" />);
export const PhotosIcon = icon(<path d="M7.5 4H20v12.5H7.5ZM4 8v12h12M7.5 14l3.8-4 3 3 2-1.8L20 14.5" />);
export const AlertIcon = icon(<path d="M12 7.5v5.5M12 16.3v.200M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z" />);
export const HangerIcon = icon(<path d="M12 10.5V9.3c0-1.2 2-1.4 2-3.3a2 2 0 0 0-4 0M12 10.5l8 5.9c.9.7.6 1.6-.500 1.6h-15c-1.1 0-1.4-.900-.500-1.6Z" />);

export const TodayIcon = icon(<path d="M12 15.8a3.8 3.8 0 1 0 0-7.6 3.8 3.8 0 0 0 0 7.6ZM12 3v1.8M12 19.2V21M3 12h1.8M19.2 12H21M5.6 5.6l1.3 1.3M17.1 17.1l1.3 1.3M18.4 5.6l-1.3 1.3M6.9 17.1l-1.3 1.3" />);
export const SwapIcon = icon(<path d="M4 8.5h14.5M15 5l3.5 3.5L15 12M20 15.5H5.5M9 12l-3.5 3.5L9 19" />);
export const PlaceIcon = icon(<path d="M12 21c4.3-4.6 6.5-8.1 6.5-11a6.5 6.5 0 0 0-13 0c0 2.9 2.2 6.4 6.5 11ZM12 12.2a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6Z" />);
export const CubeIcon = icon(<path d="m12 3.5 7.5 4.200v8.600L12 20.500l-7.500-4.200V7.700ZM4.500 7.700 12 12l7.500-4.300M12 12v8.500" />);
export const OutIcon = icon(<path d="M13.5 4.5h6v6M19.5 4.5 11 13M17 13.5v6H4.5V7h6" />);
export const PencilIcon = icon(<path d="m4.5 19.5.9-4L16 4.9l3.1 3.1L8.5 18.6ZM13.8 7.1l3.1 3.1" />);

/** These two are filled in while they are on. */
export function BookmarkIcon({ on = false, className = "size-5" }: { on?: boolean; className?: string }) {
  return <SolidIcon on={on} className={className} path="M7 4h10v16l-5-4-5 4Z" />;
}
export function HeartIcon({ on = false, className = "size-5" }: { on?: boolean; className?: string }) {
  return <SolidIcon on={on} className={className} path="M12 19.5C6.5 15.5 4 12.5 4 9.3a4.1 4.1 0 0 1 8-1.3 4.1 4.1 0 0 1 8 1.3c0 3.2-2.5 6.2-8 10.2Z" />;
}
function SolidIcon({ on, path, className }: { on: boolean; path: string; className: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill={on ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={`shrink-0 ${className}`}
    >
      <path d={path} />
    </svg>
  );
}

export function Spinner({ className = "size-4" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block shrink-0 animate-spin rounded-full border-[1.6px] border-current border-r-transparent ${className}`}
    />
  );
}
