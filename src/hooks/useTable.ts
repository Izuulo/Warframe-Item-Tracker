// Shared table machinery: click-to-sort column state, and drawing a long list in parts.
// Pairs with the presentational <SortTh> in components/ui.tsx. Each screen
// declares its own column-key union + ascending comparators; the cycle and
// persistence are handled here so no screen reimplements them.
import { useCallback, useEffect, useRef, useState } from "react";
import { usePersistedJSON } from "../lib/persist";

export interface ColSort<K extends string> {
  key: K;
  dir: "asc" | "desc";
}

/** Click-to-sort state (persisted): each header cycles asc → desc → off.
 *  `comparators` are ascending; `apply` returns a sorted copy (the input order
 *  when no column is active). Wrap `apply(rows)` in the caller's useMemo. */
export function useColumnSort<T, K extends string>(
  persistKey: string,
  comparators: Record<K, (a: T, b: T) => number>,
  initial: ColSort<K> | null = null,
) {
  const [sort, setSort] = usePersistedJSON<ColSort<K> | null>(persistKey, initial);
  const cycle = (key: K) =>
    setSort((cur) =>
      !cur || cur.key !== key
        ? { key, dir: "asc" }
        : cur.dir === "asc"
          ? { key, dir: "desc" }
          : null,
    );
  const apply = (rows: T[]): T[] => {
    if (!sort) return rows;
    const cmp = comparators[sort.key];
    return [...rows].sort((a, b) => (sort.dir === "asc" ? cmp(a, b) : -cmp(a, b)));
  };
  return { sort, cycle, apply };
}

/** Load-more paging over a (memoized) list. Resets to the first page when the
 *  caller's filter/sort `resetKey` changes — NOT on every `items` identity change.
 *  Background refetches (the price heartbeat) hand back a fresh array every ~45-60s;
 *  keying the reset on `items` would collapse an expanded list out from under the
 *  user mid-scroll. `slice` already tolerates `limit > items.length`, so a shrinking
 *  list needs no reset. Omitting `resetKey` is safe (never auto-collapses). */
export function usePaged<T>(items: T[], page = 50, resetKey?: unknown) {
  const [limit, setLimit] = useState(page);
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset paging only when the filter/sort key changes
  useEffect(() => setLimit(page), [resetKey, page]);
  return {
    visible: items.slice(0, limit),
    hasMore: items.length > limit,
    shown: Math.min(limit, items.length),
    total: items.length,
    more: () => setLimit((l) => l + page),
  };
}

/** Like `usePaged`, without the button: the list grows by itself as you scroll. Put
 *  `mark` as the ref of the last row drawn, `scroller` being the element (a selector)
 *  that scrolls it. */
export function useGrowing<T>(items: T[], page: number, scroller: string, resetKey: unknown) {
  const [limit, setLimit] = useState(page);
  // biome-ignore lint/correctness/useExhaustiveDependencies: start over only when the filter/sort key changes
  useEffect(() => setLimit(page), [resetKey, page]);
  const watching = useRef<IntersectionObserver | null>(null);
  const mark = useCallback(
    (row: Element | null) => {
      watching.current?.disconnect();
      watching.current = null;
      if (!row) return;
      // Counts from 1500px before the row comes into view, and still counts once it is
      // far above: the scrollbar can be dragged straight past it.
      watching.current = new IntersectionObserver(
        (seen) => {
          if (seen.some((e) => e.isIntersecting)) setLimit((l) => l + page);
        },
        { root: row.closest(scroller), rootMargin: "1000000px 0px 1500px 0px" },
      );
      watching.current.observe(row);
    },
    [page, scroller],
  );
  return { visible: items.slice(0, limit), hasMore: items.length > limit, mark };
}
