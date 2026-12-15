import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

export function OrreryMark(props: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" focusable="false" {...props}>
      <circle cx="16" cy="16" r="2.2" fill="currentColor" />
      <ellipse
        cx="16"
        cy="16"
        rx="13.4"
        ry="5.8"
        transform="rotate(-24 16 16)"
        stroke="currentColor"
        strokeWidth="1.1"
        opacity="0.75"
      />
      <ellipse
        cx="16"
        cy="16"
        rx="10.6"
        ry="4.4"
        transform="rotate(52 16 16)"
        stroke="currentColor"
        strokeWidth="1.1"
        opacity="0.42"
      />
      <circle cx="27.15" cy="10.95" r="1.3" fill="currentColor" />
    </svg>
  );
}

export function OverviewIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" {...props}>
      <circle cx="10" cy="10" r="2.1" fill="currentColor" />
      <ellipse
        cx="10"
        cy="10"
        rx="8.2"
        ry="3.5"
        transform="rotate(-28 10 10)"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <circle cx="16.6" cy="7.2" r="1.2" fill="currentColor" />
    </svg>
  );
}

export function MouseHintIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 14 18" fill="none" aria-hidden="true" focusable="false" {...props}>
      <rect x="2.2" y="1.6" width="9.6" height="14.8" rx="4.8" stroke="currentColor" strokeWidth="1.2" />
      <path d="M7 5.2v3.1" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

export function TouchHintIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 16 18" fill="none" aria-hidden="true" focusable="false" {...props}>
      <circle cx="8" cy="9" r="2" fill="currentColor" />
      <circle cx="8" cy="9" r="5" stroke="currentColor" strokeWidth="1.1" opacity="0.6" />
      <circle cx="8" cy="9" r="7.6" stroke="currentColor" strokeWidth="1.1" opacity="0.26" />
    </svg>
  );
}

export function ArrowLeftIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false" {...props}>
      <path
        d="M12.6 8H3.4M7.2 3.8 3 8l4.2 4.2"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ArrowRightIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false" {...props}>
      <path
        d="M3.4 8h9.2M8.8 3.8 13 8l-4.2 4.2"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 14 14" fill="none" aria-hidden="true" focusable="false" {...props}>
      <path
        d="m2.2 2.2 9.6 9.6M11.8 2.2 2.2 11.8"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}
