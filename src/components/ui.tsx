// Small shared presentational primitives used across screens.
import { memo, useEffect } from "react";
import { clsx } from "../lib/format";

// Ref-counted background-scroll lock: while any Scrim is mounted, the page's
// scroll container is frozen so the wheel scrolls the modal, not the page behind.
let scrimLocks = 0;

/** An item's picture from warframe.market. Items without one keep the space, so names line up. */
export const Glyph = memo(function Glyph({ thumb }: { thumb?: string | null }) {
  return <span className="gl">{thumb ? <img src={thumb} alt="" loading="lazy" /> : null}</span>;
});

export function StatBox({
  k,
  v,
  unit,
  d,
  dcls,
}: {
  k: string;
  v: React.ReactNode;
  unit?: string;
  d?: React.ReactNode;
  dcls?: string;
}) {
  return (
    <div className="statbox">
      <div className="k">{k}</div>
      <div className="v num">
        {v}
        {unit ? <span className="u"> {unit}</span> : null}
      </div>
      {d != null ? <div className={clsx("d", dcls)}>{d}</div> : null}
    </div>
  );
}

/** One number inside a `.dgrid`: what it is, the value, and a few words beside it. */
export function Fact({ k, v, more }: { k: string; v: React.ReactNode; more?: string | null }) {
  return (
    <div className="cell">
      <div className="k">{k}</div>
      <div className="v num">
        {v ?? <span className="muted">—</span>}
        {more ? <span className="u"> {more}</span> : null}
      </div>
    </div>
  );
}

export function Chip({
  active,
  title,
  onClick,
  children,
  count,
}: {
  active?: boolean;
  title?: string;
  onClick?: () => void;
  children: React.ReactNode;
  count?: number;
}) {
  return (
    <button type="button" className="chip" title={title} aria-pressed={!!active} onClick={onClick}>
      {children}
      {count != null ? <span className="n">{count}</span> : null}
    </button>
  );
}

/** The item name cell used by every table screen: picture + display name
 *  (+ inline tags) over a muted sub line. One component instead of the same
 *  .dnm/.di markup copy-pasted per route. */
export function ItemName({
  name,
  thumb,
  sub,
  tags,
  noGlyph,
}: {
  name: string;
  thumb?: string | null;
  sub?: React.ReactNode;
  tags?: React.ReactNode;
  /** Plain-text cell — skip the picture (e.g. relic rows, where the
   *  name itself already carries the tier). */
  noGlyph?: boolean;
}) {
  return (
    <div className="dnm">
      {noGlyph ? null : <Glyph thumb={thumb} />}
      <div className="di">
        <span className="nm">
          {name}
          {tags}
        </span>
        {sub != null ? <span className="sub">{sub}</span> : null}
      </div>
    </div>
  );
}

/** A clickable, sortable column header. Presentational — pair with `useColumnSort`
 *  (hooks/useTable.ts) for the cycle/persist logic. `right` mirrors the `.r`
 *  numeric alignment. Renders the active-direction arrow + aria-sort. */
export function SortTh<K extends string>({
  label,
  col,
  sort,
  onSort,
  right,
}: {
  label: React.ReactNode;
  col: K;
  sort: { key: K; dir: "asc" | "desc" } | null;
  onSort: (key: K) => void;
  right?: boolean;
}) {
  const active = sort?.key === col;
  return (
    <th
      className={clsx(right && "r")}
      aria-sort={active ? (sort?.dir === "asc" ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        className={clsx("th-sort", active && "sorted")}
        onClick={() => onSort(col)}
      >
        {label}
        {active ? <span className="sort-arr">{sort?.dir === "asc" ? "▲" : "▼"}</span> : null}
      </button>
    </th>
  );
}

/** Click + keyboard activation props for an interactive table row:
 *  spread onto a <tr> to make it Tab-focusable and Enter/Space-activatable.
 *  Inner controls keep working — keyboard activation only fires when the row
 *  itself has focus, and clicks on cells that stopPropagation stay theirs. */
export function rowAction(activate: () => void) {
  return {
    tabIndex: 0,
    onClick: activate,
    onKeyDown: (e: React.KeyboardEvent) => {
      if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
        e.preventDefault();
        activate();
      }
    },
  };
}

/** Modal backdrop: clicking the backdrop itself (not anything inside it)
 *  closes. Children need no stopPropagation. Every modal pairs this with
 *  useEscape — Escape is the keyboard path, the click is pointer-only. */
export function Scrim({
  onClose,
  className = "modal-scrim",
  children,
}: {
  onClose: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  // Freeze the background scroll for as long as this modal is open.
  useEffect(() => {
    scrimLocks += 1;
    document.body.classList.add("modal-open");
    return () => {
      scrimLocks -= 1;
      if (scrimLocks <= 0) {
        scrimLocks = 0;
        document.body.classList.remove("modal-open");
      }
    };
  }, []);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape (useEscape) is the keyboard equivalent
    <div
      className={className}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {children}
    </div>
  );
}

/** One full-width <tbody> status row: loading / error / empty. Mirrors the
 *  Market.tsx convention so every table screen reads the same. Render exactly
 *  one of these in place of the row map when there's nothing to show. */
export function TableStatus({
  span,
  loading,
  error,
  loadingText = "Loading…",
  errorText = "Couldn't load. Try again in a moment.",
  emptyText,
}: {
  span: number;
  loading: boolean;
  error: boolean;
  loadingText?: React.ReactNode;
  errorText?: React.ReactNode;
  emptyText: React.ReactNode;
}) {
  return (
    <tr>
      <td colSpan={span} className="muted">
        {loading ? loadingText : error ? errorText : emptyText}
      </td>
    </tr>
  );
}

/** Block-level status for non-table layouts (hero panels, grids, the drawer body). */
export function BlockStatus({ error, text }: { error?: boolean; text?: string }) {
  return (
    <div className="empty">
      {text ?? (error ? "Couldn't load. Try again in a moment." : "Loading…")}
    </div>
  );
}
