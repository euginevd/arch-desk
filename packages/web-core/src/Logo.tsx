import { useId } from "react";

// ArcVault's mark, unchanged from arcvault.com.au, then "ArcVault" and a lowercase "desk".
// Colours live in the SVG; layout comes from CSS classes, so the strict CSP needs no inline styles.
export function LogoMark({ size = 30 }: { size?: number }) {
  const id = useId();
  return (
    <svg
      className="logo-mark"
      width={size}
      height={(size * 162) / 200}
      viewBox="0 0 200 162"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={`${id}-arc`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#11303F" />
          <stop offset="1" stopColor="#2BC6C6" />
        </linearGradient>
      </defs>
      <path
        d="M46 142 L24 118 L24 56 L100 9 L176 56 L176 118 L154 142"
        fill="none"
        stroke={`url(#${id}-arc)`}
        strokeWidth="16"
        strokeLinejoin="round"
      />
      <path
        d="M68 84 L100 60 L132 84"
        fill="none"
        stroke="#4FD0A6"
        strokeWidth="13"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M68 110 L100 86 L132 110"
        fill="none"
        stroke="#25B6C0"
        strokeWidth="13"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M68 136 L100 112 L132 136"
        fill="none"
        stroke="#0C5C68"
        strokeWidth="13"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="logo">
      <LogoMark />
      <span className="logo-word">
        <b>ArcVault</b> <span>desk</span>
      </span>
    </span>
  );
}
