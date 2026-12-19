import type { ReactNode } from "react";

export type IconName =
  | "bolt"
  | "trophy"
  | "left"
  | "right"
  | "external"
  | "copy"
  | "sound"
  | "mute"
  | "wallet"
  | "ledger"
  | "target"
  | "flag"
  | "check";

const paths: Record<IconName, ReactNode> = {
  bolt: <path d="m13 2-9 12h7l-1 8 10-12h-7l1-8Z" />,
  trophy: (
    <>
      <path d="M8 3h8v7a4 4 0 0 1-8 0V3ZM8 5H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 3v6m-4 1h8" />
    </>
  ),
  left: <path d="m11 5-7 7 7 7M4 12h16" />,
  right: <path d="m13 5 7 7-7 7m7-7H4" />,
  external: <path d="M7 17 17 7M7 7h10v10" />,
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </>
  ),
  sound: <path d="M3 9h4l5-4v14l-5-4H3Zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" />,
  mute: <path d="M3 9h4l5-4v14l-5-4H3Zm13 0 5 6m0-6-5 6" />,
  wallet: (
    <>
      <path d="M20 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2M4 7h14" />
      <path d="M16 9h5v6h-5a3 3 0 0 1 0-6Z" />
    </>
  ),
  ledger: (
    <>
      <rect x="5" y="3" width="15" height="18" rx="1" />
      <path d="M8 3v18m3-13h6m-6 4h6m-6 4h4m-7-9H3m5 5H3m5 5H3" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="2" />
      <path d="M12 2v3m0 14v3M2 12h3m14 0h3" />
    </>
  ),
  flag: <path d="M5 21V4m0 1c6-4 8 4 15 0v10c-7 4-9-4-15 0" />,
  check: <path d="m5 12 4 4L19 6" />,
};

export function Icon({ name, size = 17 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      {paths[name]}
    </svg>
  );
}

export function Emblem() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 52 54"
      className="h-[54px] w-[52px] shrink-0 text-gold"
      fill="none"
    >
      <path d="M26 2 49 11v23L26 52 3 34V11Z" fill="#392418" stroke="currentColor" />
      <path d="M26 6 45 14v18L26 47 7 32V14Z" stroke="#a47542" />
      <path d="m14 23 5-3 2-8 5 3 5-3 2 8 5 3c-4 5-17 6-24 0Z" fill="currentColor" />
      <path d="m20 20 6 2 6-2" stroke="#51321f" />
      <path d="m27 25-7 9h6l-1 8 8-11h-6l1-6Z" fill="currentColor" stroke="#392418" />
    </svg>
  );
}
