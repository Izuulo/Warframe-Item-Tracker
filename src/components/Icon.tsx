// Inline SVG icons: 24-unit strokes, 1.9 wide, round caps and joins, drawn in
// the text's color. Every icon is one path string so the set stays easy to scan.
import { memo } from "react";

const circle = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const rect = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}` +
  `h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;

const PATHS = {
  // ---- screens
  home: "M3.5 10.5 12 3.5l8.5 7V20H15v-6H9v6H3.5z",
  inventory: `${rect(3, 4.5, 18, 4.5, 1.2)}M4.8 9v9A1.8 1.8 0 0 0 6.6 19.8h10.8A1.8 1.8 0 0 0 19.2 18V9M10 13h4`,
  sets:
    rect(4, 4, 6.6, 6.6, 1.6) +
    rect(13.4, 4, 6.6, 6.6, 1.6) +
    rect(4, 13.4, 6.6, 6.6, 1.6) +
    rect(13.4, 13.4, 6.6, 6.6, 1.6),
  arcanes: "M7.5 4.5h9L21 10l-9 10L3 10zM3 10h18",
  relics: "M12 3l7.5 4.5v9L12 21l-7.5-4.5v-9zM12 8.3l2.8 3.7-2.8 3.7L9.2 12z",
  ducats: `${circle(8.8, 8.8, 5.3)}M17.6 10.4a5.3 5.3 0 1 1-7.2 7.2`,
  listings: `M12.4 4H5.2A1.2 1.2 0 0 0 4 5.2v7.2l7.5 7.5a1.6 1.6 0 0 0 2.3 0l6.1-6.1a1.6 1.6 0 0 0 0-2.3z${circle(8.3, 8.3, 0.5)}`,
  sold: "M4 12a8 8 0 1 0 2.6-5.9M4 4v5h5M12 8v4.3l2.9 1.7",
  market: "M5 20v-6M10 20V5M15 20v-9M20 20v-4",
  rivens: `${rect(5.5, 3.5, 13, 17, 2.5)}M12 8.3l2.2 3.7-2.2 3.7L9.8 12z`,
  watchlist: `M2.8 12S6 5.8 12 5.8 21.2 12 21.2 12 18 18.2 12 18.2 2.8 12 2.8 12z${circle(12, 12, 2.7)}`,
  buy: `M3 4h2.3l2.3 11h10.2L20 7.5H6${circle(9, 19.2, 0.9)}${circle(16.6, 19.2, 0.9)}`,
  trends: "M3.5 16.5 9 11l4 4 7.5-7.5M15.5 7.5h5v5",
  rotation: `${circle(12, 12, 8.5)}M3.5 12h17M12 3.5c2.3 2.4 3.5 5.3 3.5 8.5s-1.2 6.1-3.5 8.5c-2.3-2.4-3.5-5.3-3.5-8.5s1.2-6.1 3.5-8.5z`,
  vendors:
    "M4.8 11.8V20h14.4v-8.2M5 4.5h14l1.7 4.7a2.9 2.9 0 0 1-5.8.2 2.9 2.9 0 0 1-5.8 0 2.9 2.9 0 0 1-5.8-.2zM10 20v-4.8h4V20",
  account: `${circle(12, 8, 3.7)}M4.8 20c.6-3.7 3.5-5.7 7.2-5.7s6.6 2 7.2 5.7`,
  settings: `${circle(12, 12, 3)}M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z`,
  // ---- actions
  plus: "M12 5v14M5 12h14",
  search: `${circle(11, 11, 6.5)}M16 16l4.5 4.5`,
  sidebar: `${rect(3.5, 4.5, 17, 15, 3)}M9.5 4.5v15`,
  refresh: "M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5",
  sync: "M12 4v11M7 10l5 5 5-5M5 20h14",
  bell: "M6.5 10a5.5 5.5 0 0 1 11 0c0 5.3 2 6.8 2 6.8h-15s2-1.5 2-6.8zM10 20a2.2 2.2 0 0 0 4 0",
  bookmark: "M8 4.5h8a1.5 1.5 0 0 1 1.5 1.5v14.5L12 16.4l-5.5 4.1V6A1.5 1.5 0 0 1 8 4.5z",
  close: "M6 6l12 12M18 6 6 18",
  check: "M5 12.5l4.5 4.5L19 7.5",
  info: `${circle(12, 12, 9)}M12 11v5.5M12 7.6v.2`,
  lock: `${rect(5.5, 11, 13, 9, 2)}M8.5 11V8a3.5 3.5 0 0 1 7 0v3`,
  filter: "M4 7h16M7 12h10M10 17h4",
  sort: "M7.5 5v14M4 15.5 7.5 19l3.5-3.5M16.5 19V5M13 8.5 16.5 5 20 8.5",
  grid:
    rect(4, 4, 6.6, 6.6, 1.6) +
    rect(13.4, 4, 6.6, 6.6, 1.6) +
    rect(4, 13.4, 6.6, 6.6, 1.6) +
    rect(13.4, 13.4, 6.6, 6.6, 1.6),
  chips: rect(3.5, 5, 17, 5.6, 1.8) + rect(3.5, 13.4, 17, 5.6, 1.8),
  rows: "M4 6.5h16M4 12h16M4 17.5h16",
  "chevron-down": "M6 9l6 6 6-6",
  "chevron-right": "M9 6l6 6-6 6",
  "arrow-right": "M5 12h14M13 6l6 6-6 6",
  "arrow-left": "M19 12H5M11 6l-6 6 6 6",
};

export type IconName = keyof typeof PATHS;

export const Icon = memo(function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="ic"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
});
