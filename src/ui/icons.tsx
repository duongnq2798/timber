import type { JSX } from "react";

/**
 * Small inline glyphs for the dock. All are decorative (`aria-hidden`); the
 * button that contains one carries the accessible name.
 */
type IconProps = { className?: string };

function svg(paths: JSX.Element, className?: string): JSX.Element {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {paths}
    </svg>
  );
}

/** A downward chevron; rotate with CSS when the panel is open. */
export function ChevronIcon({ className }: IconProps): JSX.Element {
  return svg(<path d="M4 6l4 4 4-4" />, className);
}

/** A minus sign for "collapse this panel". */
export function MinusIcon({ className }: IconProps): JSX.Element {
  return svg(<path d="M4 8h8" />, className);
}

/** Parts: a small list. */
export function PartsIcon({ className }: IconProps): JSX.Element {
  return svg(
    <>
      <path d="M3 4h10M3 8h10M3 12h6" />
    </>,
    className,
  );
}

/** Timeline: a clock. */
export function TimelineIcon({ className }: IconProps): JSX.Element {
  return svg(
    <>
      <circle cx="8" cy="8" r="5" />
      <path d="M8 5.5V8l1.8 1.2" />
    </>,
    className,
  );
}

/** Guide: a sparkle. */
export function GuideIcon({ className }: IconProps): JSX.Element {
  return svg(<path d="M8 3l1.4 3.6L13 8l-3.6 1.4L8 13l-1.4-3.6L3 8l3.6-1.4z" />, className);
}

/** Hide interface: an eye. */
export function EyeIcon({ className }: IconProps): JSX.Element {
  return svg(
    <>
      <path d="M2 8s2.2-3.5 6-3.5S14 8 14 8s-2.2 3.5-6 3.5S2 8 2 8z" />
      <circle cx="8" cy="8" r="1.6" />
    </>,
    className,
  );
}

/** Show interface again: an eye with a slash. */
export function EyeOffIcon({ className }: IconProps): JSX.Element {
  return svg(
    <>
      <path d="M2 8s2.2-3.5 6-3.5c1.1 0 2 .3 2.8.7M14 8s-2.2 3.5-6 3.5c-1.1 0-2-.3-2.8-.7" />
      <path d="M3 3l10 10" />
    </>,
    className,
  );
}
