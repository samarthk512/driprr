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
export const BackIcon = icon(<path d="M20 12H4.5M11 5.5 4.5 12l6.5 6.5" />);
export const TrashIcon = icon(<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10.2 11v5M13.8 11v5" />);
export const RedoIcon = icon(<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9M19.5 4.5V9H15" />);
export const CameraIcon = icon(<path d="M4 8h3.5l1.5-2.5h6L16.5 8H20v11H4ZM12 16.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z" />);
export const PhotosIcon = icon(<path d="M7.5 4H20v12.5H7.5ZM4 8v12h12M7.5 14l3.8-4 3 3 2-1.8L20 14.5" />);
export const AlertIcon = icon(<path d="M12 7.5v5.5M12 16.3v.200M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z" />);
export const HangerIcon = icon(<path d="M12 10.5V9.3c0-1.2 2-1.4 2-3.3a2 2 0 0 0-4 0M12 10.5l8 5.9c.9.7.6 1.6-.500 1.6h-15c-1.1 0-1.4-.900-.500-1.6Z" />);

export function Spinner({ className = "size-4" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block shrink-0 animate-spin rounded-full border-[1.6px] border-current border-r-transparent ${className}`}
    />
  );
}
