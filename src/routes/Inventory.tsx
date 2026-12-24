import { useQueryClient } from "@tanstack/react-query";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { Dropdown, type DropdownOption } from "../components/Dropdown";
import { Icon } from "../components/Icon";
import { ItemTags } from "../components/ItemTags";
import { Spark } from "../components/charts";
import { BlockStatus, Chip, Glyph, ItemName, SortTh, StatBox, rowAction } from "../components/ui";
import { useInventory, useListings, usePricingProgress, useSummary } from "../hooks/queries";
import {
  CATEGORY_LABELS,
  clsx,
  fmt,
  fmtK,
  glyph,
  kindOf,
  pct,
  relativeDay,
  tier,
  trendOf,
} from "../lib/format";
import { usePersisted } from "../lib/persist";
import { usePageSearch } from "../lib/searchContext";
import { compileQuery } from "../lib/searchQuery";
import { inventorySchema } from "../lib/searchSchemas";
import type { InventoryRow } from "../lib/types";

type SortKey = "value-desc" | "value-asc" | "trend" | "name";
type ViewKey = "grid" | "chips" | "list";
const CATS = ["warframe", "weapon", "set", "mod", "arcane"] as const;

const SORT_OPTS: readonly DropdownOption[] = [
  ["value-desc", "Highest value"],
  ["value-asc", "Lowest value"],
  ["trend", "Rising most"],
  ["name", "Name"],
];
const SOURCE_OPTS: readonly DropdownOption[] = [
  ["all", "Any source"],
  ["de_scan", "Game scan"],
  ["wfm_import", "From listings"],
  ["manual", "Added by hand"],
];
const CAT_OPTS: readonly DropdownOption[] = [
  ["all", "All categories"],
  ...CATS.map((c) => [c, CATEGORY_LABELS[c]] as const),
];
// Full market value of a row (the optimistic "ceiling"): rank-aware value_plat for
// mods/arcanes, else median × qty.
const rowValue = (r: InventoryRow) => r.value_plat ?? (r.median_plat ?? 0) * r.qty;
// Liquidation-adjusted value — the honest worth. Drives totals + sort so illiquid
// hoards sink instead of inflating the inventory.
const realValue = (r: InventoryRow) => r.realizable_plat ?? rowValue(r);

// Click-to-sort state for the List view's column headers. Each header cycles
// asc → desc → off; when set it overrides the toolbar sort dropdown.
type ColKey = "name" | "trend" | "qty" | "unit" | "stack";
interface ColSort {
  key: ColKey;
  dir: "asc" | "desc";
}
// Ascending comparator for one List-view column; descending negates the result.
const colCompare = (a: InventoryRow, b: InventoryRow, key: ColKey): number => {
  switch (key) {
    case "name":
      return a.display_name.localeCompare(b.display_name);
    case "trend":
      return (a.delta_7d ?? 0) - (b.delta_7d ?? 0);
    case "qty":
      return a.qty - b.qty;
    case "unit":
      return (a.median_plat ?? 0) - (b.median_plat ?? 0);
    default:
      return realValue(a) - realValue(b);
  }
};

/** Everything a tile or chip leaves out, for the hover text. */
function hoverText(row: InventoryRow, listed?: boolean): string {
  const facts = [
    kindOf(row.part_type, row.category),
    `${row.qty} owned`,
    row.delta_7d == null ? null : `${pct(row.delta_7d)} in 7 days`,
    row.trend === "up" ? "hot" : null,
    row.is_vaulted ? "vaulted" : null,
    listed ? "listed for sale" : null,
    row.excluded ? "not counted in your portfolio" : null,
  ].filter(Boolean);
  const slow =
    !row.excluded && row.liquidity != null && row.liquidity < 0.95
      ? `\nSells for about ${fmt(row.realizable_plat)}p of ${fmt(rowValue(row))}p${
          row.days_to_sell != null ? `, in ${fmt(row.days_to_sell)} days` : ""
        }`
      : "";
  const doubt =
    row.confidence && row.confidence !== "high"
      ? `\nThe price is a ${row.confidence}-confidence guess`
      : "";
  return `${row.display_name}\n${facts.join(", ")}${slow}${doubt}`;
}

interface CellProps {
  row: InventoryRow;
  onOpen: (slug: string) => void;
  listed?: boolean;
}

// Grid view: the picture, what one is worth, how many, and a line for the 7-day trend.
const Tile = memo(function Tile({ row, onOpen, listed }: CellProps) {
  const plat = row.excluded ? null : row.median_plat;
  return (
    <button
      type="button"
      className={clsx(
        "tile",
        `t-${tier(row.median_plat)}`,
        trendOf(row.delta_7d),
        row.excluded && "excluded",
      )}
      onClick={() => onOpen(row.slug)}
      title={hoverText(row, listed)}
    >
      {row.thumbnail_url ? (
        <img className="glyph-img" src={row.thumbnail_url} alt="" loading="lazy" />
      ) : (
        <span className="glyph">{glyph(row.display_name)}</span>
      )}
      {row.qty > 1 ? <span className="qty num">{row.qty}</span> : null}
      <span className="pl num">{plat == null ? "—" : `${fmt(plat)}p`}</span>
    </button>
  );
});

// Chips view: a wider row: full item name (ellipsis), part, price and 7-day move.
const ChipItem = memo(function ChipItem({ row, onOpen, listed }: CellProps) {
  const plat = row.excluded ? null : row.median_plat;
  const d = row.excluded ? null : row.delta_7d;
  return (
    <button
      type="button"
      className={clsx("chip-it", `t-${tier(row.median_plat)}`, row.excluded && "excluded")}
      onClick={() => onOpen(row.slug)}
      title={hoverText(row, listed)}
    >
      <Glyph name={row.display_name} thumb={row.thumbnail_url} />
      <span className="ci-mid">
        <span className="ci-nm">{row.display_name}</span>
        <span className="ci-sub">
          {kindOf(row.part_type, row.category)}
          {row.qty > 1 ? `, ${row.qty} owned` : ""}
        </span>
      </span>
      <span className="ci-r">
        <span className="ci-pl num">{plat == null ? "—" : `${fmt(plat)}p`}</span>
        <span className={clsx("ci-d num", d == null ? "muted" : d >= 0 ? "pos" : "neg")}>
          {d == null ? "" : `${d >= 0 ? "+" : ""}${Math.round(d)}%`}
        </span>
      </span>
    </button>
  );
});

// List view: the shared data table.
const InvTable = memo(function InvTable({
  rows,
  onOpen,
  colSort,
  onSort,
  listed,
}: {
  rows: InventoryRow[];
  onOpen: (slug: string) => void;
  colSort: ColSort | null;
  onSort: (key: ColKey) => void;
  listed: Set<string>;
}) {
  return (
    <table className="dtable inv-tbl">
      <thead>
        <tr>
          <SortTh<ColKey> label="Item" col="name" sort={colSort} onSort={onSort} />
          <SortTh<ColKey> label="7 days" col="trend" sort={colSort} onSort={onSort} right />
          <SortTh<ColKey> label="Qty" col="qty" sort={colSort} onSort={onSort} right />
          <SortTh<ColKey> label="Price" col="unit" sort={colSort} onSort={onSort} right />
          <SortTh<ColKey> label="Value" col="stack" sort={colSort} onSort={onSort} right />
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const plat = row.median_plat;
          const d = row.delta_7d;
          const up = d == null ? undefined : d >= 0;
          return (
            <tr
              key={row.slug}
              className={clsx(row.excluded && "excluded")}
              {...rowAction(() => onOpen(row.slug))}
            >
              <td>
                <ItemName
                  name={row.display_name}
                  thumb={row.thumbnail_url}
                  tags={
                    <>
                      <ItemTags
                        trend={row.trend}
                        vaulted={row.is_vaulted}
                        listed={listed.has(row.slug)}
                      />
                      {row.excluded ? (
                        <span className="itag" title="Not counted in your portfolio value">
                          Excluded
                        </span>
                      ) : null}
                    </>
                  }
                  sub={
                    <>
                      {kindOf(row.part_type, row.category)}
                      {row.first_added_at ? `, added ${relativeDay(row.first_added_at)}` : ""}
                    </>
                  }
                />
              </td>
              <td className="r">
                <span className="tcell">
                  <Spark data={row.spark} w={56} h={20} up={up} />
                  {d == null ? (
                    <span className="muted">—</span>
                  ) : (
                    <span className={up ? "pos" : "neg"}>
                      {up ? "+" : ""}
                      {Math.round(d)}%
                    </span>
                  )}
                </span>
              </td>
              <td className="r num">{row.qty}</td>
              <td className="r num">{row.excluded ? "—" : plat == null ? "—" : `${fmt(plat)}p`}</td>
              <td className="r num stk">{row.excluded ? "—" : `${fmt(realValue(row))}p`}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
});

const Section = memo(function Section({
  title,
  rows,
  onOpen,
  view,
  colSort,
  onSort,
  listed,
}: {
  title: string;
  rows: InventoryRow[];
  onOpen: (slug: string) => void;
  view: ViewKey;
  colSort: ColSort | null;
  onSort: (key: ColKey) => void;
  listed: Set<string>;
}) {
  const [open, setOpen] = useState(true);
  const stack = rows.reduce((s, r) => s + realValue(r), 0);
  return (
    <div className="section">
      <div
        className="sec-h"
        // biome-ignore lint/a11y/useSemanticElements: header contains an <h2> — invalid inside a native button
        role="button"
        aria-expanded={open}
        tabIndex={0}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
            e.preventDefault();
            setOpen((o) => !o);
          }
        }}
      >
        <span className={clsx("tw", open && "open")}>
          <Icon name="chevron-right" />
        </span>
        <h2>{title}</h2>
        <span className="ct">{rows.length}</span>
        <span className="tot num">{fmt(stack)}p</span>
      </div>
      {open ? (
        rows.length === 0 ? (
          <div className="empty">No items match.</div>
        ) : view === "chips" ? (
          <div className="chips">
            {rows.map((r) => (
              <ChipItem key={r.slug} row={r} onOpen={onOpen} listed={listed.has(r.slug)} />
            ))}
          </div>
        ) : view === "list" ? (
          <InvTable rows={rows} onOpen={onOpen} colSort={colSort} onSort={onSort} listed={listed} />
        ) : (
          <div className="grid">
            {rows.map((r) => (
              <Tile key={r.slug} row={r} onOpen={onOpen} listed={listed.has(r.slug)} />
            ))}
          </div>
        )
      ) : null}
    </div>
  );
});

const LAYOUTS: [ViewKey, string][] = [
  ["grid", "Grid"],
  ["chips", "Cards"],
  ["list", "List"],
];
const SIZES: [string, string][] = [
  ["dense", "Small"],
  ["", "Normal"],
  ["tile-lg", "Large"],
];
const PRICES: [string, string][] = [
  ["", "Always"],
  ["labels-hi", "Only 45p and up"],
  ["labels-hover", "On hover"],
];

// How the items are laid out: one menu for the layout and everything about the tiles.
function ViewMenu({
  view,
  setView,
  size,
  setSize,
  labels,
  setLabels,
  magnify,
  setMagnify,
  hideExcluded,
  setHideExcluded,
}: {
  view: ViewKey;
  setView: (v: ViewKey) => void;
  size: string;
  setSize: (v: string) => void;
  labels: string;
  setLabels: (v: string) => void;
  magnify: boolean;
  setMagnify: (v: boolean) => void;
  hideExcluded: boolean;
  setHideExcluded: (v: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [open]);

  // stopPropagation keeps the panel open across multiple toggles (the window click
  // listener that closes it won't fire). Buttons stay keyboard-accessible.
  const opt = (active: boolean, label: string, apply: () => void) => (
    <button
      key={label}
      type="button"
      className={clsx("viewopt", active && "on")}
      onClick={(e) => {
        e.stopPropagation();
        apply();
      }}
    >
      <span>{label}</span>
      {active ? <Icon name="check" /> : null}
    </button>
  );

  return (
    <div className="viewsel">
      <button
        type="button"
        className="viewbtn"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
      >
        View
        <Icon name="chevron-down" />
      </button>
      {open ? (
        <div className="viewmenu r">
          {LAYOUTS.map(([k, l]) => opt(view === k, l, () => setView(k)))}
          {view === "grid" ? (
            <>
              <div className="vohead vosep">Tile size</div>
              {SIZES.map(([k, l]) => opt(size === k, l, () => setSize(k)))}
              <div className="vohead vosep">Show prices</div>
              {PRICES.map(([k, l]) => opt(labels === k, l, () => setLabels(k)))}
            </>
          ) : null}
          <div className="vosep" />
          {view === "grid" ? opt(magnify, "Enlarge on hover", () => setMagnify(!magnify)) : null}
          {opt(hideExcluded, "Hide excluded mods", () => setHideExcluded(!hideExcluded))}
        </div>
      ) : null}
    </div>
  );
}

export function Inventory({ onOpen }: { onOpen: (slug: string) => void }) {
  const search = usePageSearch();
  const { data: inv = [], isLoading, isError } = useInventory();
  const { data: summary } = useSummary();
  // Slugs with an active warframe.market sell order.
  const { data: listings = [] } = useListings();
  const listedSlugs = useMemo(() => new Set(listings.map((l) => l.slug)), [listings]);
  const { data: progress } = usePricingProgress();
  const qc = useQueryClient();
  // The progress query already polls (2s active); piggyback off its updates to
  // refresh totals as items get priced and once when the sync ends — no extra
  // timer double-polling on top of it.
  const priced = progress?.priced ?? 0;
  const active = !!progress?.active;
  useEffect(() => {
    if (!active && priced === 0) return; // no sync has happened this session
    qc.invalidateQueries({ queryKey: ["summary"] });
    qc.invalidateQueries({ queryKey: ["inventory"] });
  }, [priced, active, qc]);
  const [cat, setCat] = useState<string>("all");
  const [src, setSrc] = useState<string>("all");
  const [hot, setHot] = useState(false);
  const [vaulted, setVaulted] = useState(false);
  const [sort, setSort] = usePersisted<SortKey>("wfit-inv-sort", "value-desc");
  // List-view column-header sorting. Clicking a header cycles asc → desc → off;
  // while active it overrides the toolbar sort dropdown (which clears it on change).
  const [colSort, setColSort] = useState<ColSort | null>(null);
  const cycleSort = useCallback((key: ColKey) => {
    setColSort((cur) => {
      if (!cur || cur.key !== key) return { key, dir: "asc" };
      if (cur.dir === "asc") return { key, dir: "desc" };
      return null;
    });
  }, []);
  const [view, setView] = usePersisted<ViewKey>("wfit-inv-view", "grid");
  const [size, setSize] = usePersisted<string>("wfit-inv-size", "");
  const [labels, setLabels] = usePersisted<string>("wfit-inv-labels", "");
  const [magnify, setMagnify] = useState(() => {
    try {
      return localStorage.getItem("wfit-inv-magnify") !== "0";
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("wfit-inv-magnify", magnify ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [magnify]);
  const [hideExcluded, setHideExcludedStr] = usePersisted<"1" | "0">("wfit-inv-hide-excl", "0");
  const hideExcl = hideExcluded === "1";
  const setHideExcluded = (v: boolean) => setHideExcludedStr(v ? "1" : "0");

  const query = search.trim();
  const { test } = useMemo(() => compileQuery(query, inventorySchema), [query]);
  const filtered = useMemo(() => {
    // Hot and Category are independent axes that combine with the topbar query.
    const rows = inv.filter((r) => {
      if (hideExcl && r.excluded) return false;
      if (!test(r)) return false;
      if (hot && r.trend !== "up") return false;
      if (vaulted && !r.is_vaulted) return false;
      if (src !== "all" && r.source !== src) return false;
      return true;
    });
    const sorted = [...rows];
    sorted.sort((a, b) => {
      if (colSort) {
        const c = colCompare(a, b, colSort.key);
        return colSort.dir === "asc" ? c : -c;
      }
      switch (sort) {
        case "value-asc":
          return realValue(a) - realValue(b);
        case "trend":
          return (b.delta_7d ?? 0) - (a.delta_7d ?? 0);
        case "name":
          return a.display_name.localeCompare(b.display_name);
        default:
          return realValue(b) - realValue(a);
      }
    });
    return sorted;
  }, [inv, test, hot, vaulted, src, sort, colSort, hideExcl]);

  const byCat = useMemo(() => {
    const map = new Map<string, InventoryRow[]>();
    for (const r of filtered) {
      if (!map.has(r.category)) map.set(r.category, []);
      map.get(r.category)!.push(r);
    }
    return map;
  }, [filtered]);

  // Section visibility (spec §3.5): hide non-selected categories; hide an emptied
  // section unless a specific category is selected with no hot/query filter.
  const filtering = hot || vaulted || src !== "all" || query !== "";
  const visible = CATS.filter((c) => {
    if (cat !== "all" && cat !== c) return false;
    const rows = byCat.get(c) ?? [];
    if (rows.length === 0) return cat === c && !filtering;
    return true;
  });

  return (
    <div className={clsx("inv-root", size, labels, !magnify && "no-magnify")}>
      <div className="statband">
        <StatBox
          k="Portfolio"
          v={fmtK(summary?.realizable_plat)}
          unit="p"
          d={`${fmtK(summary?.total_plat)}p at full price`}
        />
        <StatBox
          k="In 7 days"
          v={
            <span className={(summary?.portfolio_7d ?? 0) >= 0 ? "pos" : "neg"}>
              {summary?.portfolio_7d == null ? "—" : pct(summary.portfolio_7d)}
            </span>
          }
        />
        <StatBox
          k="Items"
          v={fmt(summary?.part_count)}
          d={`${fmt(summary?.distinct_count)} different`}
        />
        <StatBox k="Ducats" v={fmt(summary?.total_ducats)} />
        <StatBox k="Hot items" v={fmt(summary?.hot_count)} />
        <StatBox k="Sold in 7 days" v={fmt(summary?.sold_7d)} unit="p" />
      </div>

      <div className="tools">
        <Chip active={hot} title="Only items rising in price" onClick={() => setHot((h) => !h)}>
          Hot
        </Chip>
        <Chip
          active={vaulted}
          title="Only items you can no longer farm"
          onClick={() => setVaulted((v) => !v)}
        >
          Vaulted
        </Chip>
        <Dropdown value={cat} options={CAT_OPTS} onChange={setCat} />
        <Dropdown
          value={src}
          options={SOURCE_OPTS}
          onChange={setSrc}
          title="How the item was added"
        />
        <span className="sp" />
        <Dropdown
          icon="sort"
          value={sort}
          options={SORT_OPTS}
          onChange={(v) => {
            setSort(v as SortKey);
            setColSort(null);
          }}
          align="right"
          title="Sort items"
        />
        <ViewMenu
          view={view}
          setView={setView}
          size={size}
          setSize={setSize}
          labels={labels}
          setLabels={setLabels}
          magnify={magnify}
          setMagnify={setMagnify}
          hideExcluded={hideExcl}
          setHideExcluded={setHideExcluded}
        />
      </div>

      {isError ? (
        <BlockStatus error />
      ) : isLoading ? (
        <BlockStatus />
      ) : visible.length === 0 ? (
        <div className="empty">
          {inv.length === 0 ? (
            <>
              Nothing here yet. Use <b>Add items</b> to start tracking what you own.
            </>
          ) : (
            "No items match."
          )}
        </div>
      ) : (
        visible.map((c) => (
          <Section
            key={c}
            title={CATEGORY_LABELS[c]}
            rows={byCat.get(c) ?? []}
            onOpen={onOpen}
            view={view}
            colSort={colSort}
            onSort={cycleSort}
            listed={listedSlugs}
          />
        ))
      )}

      {view === "list" || visible.length === 0 ? null : (
        <div className="legend">
          <span className="t-rare">15p and up</span>
          <span className="t-legend">45p and up</span>
          <span className="t-exotic">120p and up</span>
          {view === "grid" ? <span>The line under a tile shows its price over 7 days</span> : null}
        </div>
      )}
    </div>
  );
}
