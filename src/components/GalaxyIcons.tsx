import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

/** A small sun inside an orbit, used for the Solar System scale switch. */
export function SolarIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" {...props}>
      <circle cx="10" cy="10" r="2.15" fill="currentColor" />
      <ellipse
        cx="10"
        cy="10"
        rx="8.3"
        ry="3.6"
        transform="rotate(-30 10 10)"
        stroke="currentColor"
        strokeWidth="1.15"
        opacity="0.62"
      />
      <circle cx="16.7" cy="6.9" r="1.25" fill="currentColor" />
    </svg>
  );
}

/** A compact four-point sparkle, used for the star-system scale switch. */
export function StarIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" {...props}>
      <path
        d="M10 1.8c.55 3.9 2.35 6.4 8.2 8.2-5.85 1.8-7.65 4.3-8.2 8.2-.55-3.9-2.35-6.4-8.2-8.2 5.85-1.8 7.65-4.3 8.2-8.2Z"
        fill="currentColor"
      />
    </svg>
  );
}

/** Two loose spiral arms around a core, used for the Milky Way scale switch. */
export function GalaxyIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" {...props}>
      <path
        d="M10 10c.55-1.35 2.15-1.85 3.35-1 1.45 1.02 1.3 3.35-.2 4.55-1.8 1.45-4.55 1.05-6-0.75C5.35 10.85 5.6 7.55 7.85 5.75c2.6-2.05 6.7-1.45 8.55 1.65"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinecap="round"
      />
      <circle cx="10" cy="10" r="1.35" fill="currentColor" />
    </svg>
  );
}
