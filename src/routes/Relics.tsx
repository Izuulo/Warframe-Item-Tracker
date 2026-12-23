// The Relics browser: every known relic (owned or not) in one full-screen
// spreadsheet, squad-aware drop EV, burn-order default sort, and heavy filters.
// Clicking a row opens the RelicDrawer (per-refinement EV/ROI + drop table).
import { useMemo } from "react";
import { Dropdown } from "../components/Dropdown";
import { FilterMenu } from "../components/FilterMenu";
import { VaultedTag } from "../components/ItemTags";
import { Chip, ItemName, SortTh, TableStatus, rowAction } from "../components/ui";
import { useImportScannedRelics, useRelicBrowser } from "../hooks/queries";
import { useColumnSort, useGrowing } from "../hooks/useTable";
import { clsx, fmt } from "../lib/format";
import { usePersisted } from "../lib/persist";
import { usePageSearch } from "../lib/searchContext";
import { compileQuery } from "../lib/searchQuery";
import { relicsSchema } from "../lib/searchSchemas";
import type { RelicBrowserRow } from "../lib/types";

const TIERS = ["Lith", "Meso", "Neo", "Axi", "Requiem"] as const;
const TIER_ORDER: Record<string, number> = Object.fromEntries(TIERS.map((t, i) => [t, i]));
const TIER_OPTIONS = [["all", "All tiers"], ...TIERS.map((t) => [t, t] as const)] as const;
const REFINEMENTS = ["Intact", "Exceptional", "Flawless", "Radiant"] as const;
// Filtering by refinement implies owned — an unowned catalog row has no stacks.
const REF_OPTIONS = [
  ["all", "Any refinement"],
  ...REFINEMENTS.map((r) => [r, r] as const),
] as const;
const SQUADS = [
  ["1", "Solo"],
  ["2", "Squad of 2"],
  ["3", "Squad of 3"],
  ["4", "Squad of 4"],
] as const;

export type OpenRelicFn = (tier: string, name: string) => void;

type Col = "name" | "tier" | "qty" | "ev" | "rare" | "ducats" | "owned" | "score";
const CMP: Record<Col, (a: RelicBrowserRow, b: RelicBrowserRow) => number> = {
  name: (a, b) => a.display_name.localeCompare(b.display_name),
  tier: (a, b) => (TIER_ORDER[a.tier] ?? 9) - (TIER_ORDER[b.tier] ?? 9),
  qty: (a, b) => a.qty - b.qty,
  ev: (a, b) => a.ev_plat - b.ev_plat,
  rare: (a, b) => (a.rare_plat ?? -1) - (b.rare_plat ?? -1),
  ducats: (a, b) => a.ducat_ev - b.ducat_ev,
  owned: (a, b) => a.drops_owned - b.drops_owned,
  score: (a, b) => a.score - b.score,
};

// The default "what do I feed the fissure" order: owned-unprotected by burn
// score, then owned-protected (still visible, demoted), then the unowned catalog
// by EV. Protection demotes here — in presentation — so the backend score stays a
// pure priority signal.
function burnOrder(a: RelicBrowserRow, b: RelicBrowserRow): number {
  const group = (r: RelicBrowserRow) => (r.qty > 0 ? (r.protected ? 1 : 0) : 2);
  const ga = group(a);
  const gb = group(b);
  if (ga !== gb) return ga - gb;
  const cmp = ga === 2 ? b.ev_plat - a.ev_plat : b.score - a.score;
  return cmp || a.display_name.localeCompare(b.display_name);
}

type Signal = "set" | "wanted" | "protected" | "vaulted";
const SIGNAL_CHIPS: [Signal, string, string][] = [
  ["set", "Completes a set", "Finishes a set that is one part away"],
  ["wanted", "Wanted", "Drops something on your watchlist or buy list"],
  ["vaulted", "Vaulted", "No longer farmable"],
];

function matchesSignal(r: RelicBrowserRow, s: Signal): boolean {
  switch (s) {
    case "set":
      return r.sets.length > 0;
    case "wanted":
      return r.wanted;
    case "protected":
      return r.protected;
    case "vaulted":
      return r.vaulted;
  }
}

export function Relics({
  openRelic,
  onOpenRelic,
}: {
  /** The relic whose panel is open, marked in the table. */
  openRelic: { tier: string; name: string } | null;
  onOpenRelic: OpenRelicFn;
}) {
  const [squadStr, setSquad] = usePersisted<string>("wfit-relic-squad", "1");
  const squad = Number(squadStr) || 1;
  const { data: rows = [], isLoading, isError } = useRelicBrowser(squad);
  const importScan = useImportScannedRelics();
  const search = usePageSearch();

  const [ownedOnly, setOwnedOnly] = usePersisted<"1" | "0">("wfit-relic-owned", "0");
  const [tierFilter, setTierFilter] = usePersisted<string>("wfit-relic-tier", "all");
  const [refFilter, setRefFilter] = usePersisted<string>("wfit-relic-ref", "all");
  const [rareMinStr, setRareMin] = usePersisted<string>("wfit-relic-rare-min", "0");
  const rareMin = Number(rareMinStr) || 0;
  const [signals, setSignals] = usePersisted<string>("wfit-relic-signals", "");
  const active = useMemo(() => new Set(signals.split(",").filter(Boolean) as Signal[]), [signals]);
  const toggleSignal = (s: Signal) => {
    const next = new Set(active);
    if (next.has(s)) next.delete(s);
    else next.add(s);
    setSignals([...next].join(","));
  };

  const sort = useColumnSort<RelicBrowserRow, Col>("wfit-relic-sort-v2", CMP, null);

  const { test } = useMemo(() => compileQuery(search, relicsSchema), [search]);
  const view = useMemo(() => {
    const filtered = rows.filter(
      (r) =>
        test(r) &&
        (ownedOnly === "0" || r.qty > 0) &&
        (tierFilter === "all" || r.tier === tierFilter) &&
        (refFilter === "all" || r.stacks.some((s) => s.refinement === refFilter && s.qty > 0)) &&
        (rareMin === 0 || (r.rare_plat ?? 0) > rareMin) &&
        [...active].every((s) => matchesSignal(r, s)),
    );
    // No column sort chosen → burn order (the whole point of the screen).
    return sort.sort ? sort.apply(filtered) : [...filtered].sort(burnOrder);
  }, [rows, test, ownedOnly, tierFilter, refFilter, rareMin, active, sort.sort, sort.apply]);

  // Drawn in parts as you scroll: the whole catalog at once makes opening the screen
  // and every filter click noticeably slow.
  const drawn = useGrowing(
    view,
    120,
    ".rtable-scroll",
    [
      search,
      ownedOnly,
      tierFilter,
      refFilter,
      rareMin,
      signals,
      sort.sort?.key,
      sort.sort?.dir,
    ].join(),
  );

  const totals = useMemo(() => {
    let ownedRelics = 0;
    let ownedQty = 0;
    let ev = 0;
    let ducats = 0;
    for (const r of view) {
      if (r.qty > 0) {
        ownedRelics += 1;
        ownedQty += r.qty;
        ev += r.ev_plat * r.qty;
        ducats += r.ducat_ev * r.qty;
      }
    }
    return { ownedRelics, ownedQty, ev, ducats };
  }, [view]);

  return (
    <div className="rtable-wrap">
      <div className="mkt-filters rtable-filters">
        <Chip
          active={ownedOnly === "1"}
          onClick={() => setOwnedOnly(ownedOnly === "1" ? "0" : "1")}
        >
          Owned
        </Chip>
        {SIGNAL_CHIPS.map(([s, label, hint]) => (
          <Chip key={s} title={hint} active={active.has(s)} onClick={() => toggleSignal(s)}>
            {label}
          </Chip>
        ))}
        <Dropdown value={tierFilter} options={TIER_OPTIONS} onChange={setTierFilter} title="Tier" />
        <FilterMenu
          count={
            Number(refFilter !== "all") + Number(rareMin > 0) + Number(active.has("protected"))
          }
        >
          <label className="fm-row">
            Refinement
            <select value={refFilter} onChange={(e) => setRefFilter(e.target.value)}>
              {REF_OPTIONS.map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="fm-row">
            Rare drop worth over
            <span className="fm-num">
              <input
                type="number"
                min={0}
                placeholder="0"
                value={rareMinStr === "0" ? "" : rareMinStr}
                onChange={(e) => setRareMin(e.target.value.trim() || "0")}
              />
              p
            </span>
          </label>
          <label className="fm-row">
            Only protected relics
            <input
              type="checkbox"
              checked={active.has("protected")}
              onChange={() => toggleSignal("protected")}
            />
          </label>
        </FilterMenu>
        <span className="sp" />
        <Dropdown
          value={squadStr}
          options={SQUADS}
          onChange={setSquad}
          align="right"
          title="How many of you run the same relic. The value per crack becomes the best of that many drops."
        />
        <button
          type="button"
          className="chip"
          disabled={importScan.isPending}
          onClick={() => importScan.mutate()}
        >
          {importScan.isPending ? "Scanning…" : "Import from game"}
        </button>
      </div>

      <div className="rtable-scroll">
        <table className="dtable rtable">
          <thead>
            <tr>
              <SortTh<Col> label="Relic" col="name" sort={sort.sort} onSort={sort.cycle} />
              <SortTh<Col> label="Tier" col="tier" sort={sort.sort} onSort={sort.cycle} />
              <SortTh<Col> label="Qty" col="qty" sort={sort.sort} onSort={sort.cycle} right />
              <SortTh<Col> label="Per crack" col="ev" sort={sort.sort} onSort={sort.cycle} right />
              <SortTh<Col>
                label="Rare drop"
                col="rare"
                sort={sort.sort}
                onSort={sort.cycle}
                right
              />
              <SortTh<Col> label="Ducats" col="ducats" sort={sort.sort} onSort={sort.cycle} right />
              <SortTh<Col>
                label="Drops owned"
                col="owned"
                sort={sort.sort}
                onSort={sort.cycle}
                right
              />
              <SortTh<Col> label="Priority" col="score" sort={sort.sort} onSort={sort.cycle} />
            </tr>
          </thead>
          <tbody>
            {isLoading || isError || view.length === 0 ? (
              <TableStatus
                span={8}
                loading={isLoading}
                error={isError}
                emptyText={
                  rows.length === 0
                    ? "No relic data yet. Run “Update game data” in Settings to fetch the relic tables."
                    : "No relics match the current filters."
                }
              />
            ) : (
              drawn.visible.map((r, i) => (
                <RelicRow
                  key={`${r.tier}-${r.relic_name}`}
                  r={r}
                  mark={drawn.hasMore && i === drawn.visible.length - 1 ? drawn.mark : undefined}
                  open={openRelic?.tier === r.tier && openRelic.name === r.relic_name}
                  onOpenRelic={onOpenRelic}
                />
              ))
            )}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={8}>
                {fmt(view.length)} relics, {fmt(totals.ownedRelics)} owned ({fmt(totals.ownedQty)}{" "}
                in all), worth about {fmt(Math.round(totals.ev))}p or{" "}
                <span className="ducat">{fmt(Math.round(totals.ducats))}</span> ducats
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function RelicRow({
  r,
  mark,
  open,
  onOpenRelic,
}: {
  r: RelicBrowserRow;
  mark?: React.Ref<HTMLTableRowElement>;
  open: boolean;
  onOpenRelic: OpenRelicFn;
}) {
  const scanned = r.stacks.some((s) => s.source === "de_scan");
  return (
    <tr
      ref={mark}
      className={clsx(
        "rt-row",
        open && "on",
        r.qty === 0 && "rt-unowned",
        r.protected && "rt-protected",
      )}
      {...rowAction(() => onOpenRelic(r.tier, r.relic_name))}
    >
      <td>
        <ItemName
          name={r.display_name}
          noGlyph
          tags={
            <>
              {r.vaulted ? <VaultedTag /> : null}
              {r.aya ? (
                <span
                  className="itag itag-aya"
                  title="In Varzia's current Prime Resurgence stock, for Aya"
                >
                  Aya
                </span>
              ) : null}
              {r.protected ? (
                <span className="itag itag-prot" title="You marked this one not to be cracked">
                  Protected
                </span>
              ) : null}
              {scanned ? <span className="itag itag-scan">Scanned</span> : null}
            </>
          }
          sub={
            r.qty === 0 ? (
              r.best_reward ? (
                <>
                  {r.best_reward}
                  {r.best_reward_plat != null ? ` ${fmt(r.best_reward_plat)}p` : ""}
                </>
              ) : (
                "No priced drops"
              )
            ) : undefined
          }
        />
      </td>
      <td className={clsx("relic-tier", r.tier.toLowerCase())}>{r.tier}</td>
      {/* One line per owned refinement stack — stacked vertically, never joined
          side by side. Full refinement names so the label needs no decoding. */}
      <td className="r num rt-qty">
        {r.qty === 0 ? (
          <span className="muted">—</span>
        ) : (
          r.stacks.map((s) => (
            <div key={s.refinement}>
              <span className="rt-ref">{s.refinement}</span> {s.qty}
            </div>
          ))
        )}
      </td>
      <td className={clsx("r num", r.ev_plat === 0 && "muted")}>{fmt(Math.round(r.ev_plat))}p</td>
      <td className="r num">
        {r.rare_plat != null ? (
          <span className="rt-rare" title={r.rare_reward ?? undefined}>
            {fmt(r.rare_plat)}p
          </span>
        ) : (
          <span className="muted">—</span>
        )}
      </td>
      <td className={clsx("r num", r.ducat_ev === 0 && "muted")}>{fmt(Math.round(r.ducat_ev))}</td>
      <td className={clsx("r num", r.drops_total === 0 && "muted")}>
        {r.drops_total > 0 ? (
          <span className={clsx(r.drops_owned === r.drops_total && "pos")}>
            {r.drops_owned}/{r.drops_total}
          </span>
        ) : (
          "—"
        )}
      </td>
      <td>
        <span className="rt-signals">
          {r.sets.length > 0 ? <span className="set">Set</span> : null}
          {r.wanted ? <span>Wanted</span> : null}
        </span>
      </td>
    </tr>
  );
}
