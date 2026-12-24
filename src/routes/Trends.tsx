import { useMemo } from "react";
import { MiniArea, RangeBar, Spark } from "../components/charts";
import {
  BlockStatus,
  Chip,
  ItemName,
  SortTh,
  StatBox,
  TableStatus,
  rowAction,
} from "../components/ui";
import { useTrends } from "../hooks/queries";
import { useColumnSort, usePaged } from "../hooks/useTable";
import { CATEGORY_LABELS, clsx, fmt, pct } from "../lib/format";
import { usePersisted } from "../lib/persist";
import { usePageSearch } from "../lib/searchContext";
import { compileQuery } from "../lib/searchQuery";
import { trendsSchema } from "../lib/searchSchemas";
import type { HeatRow, TrendRow } from "../lib/types";

const TFS = ["24h", "7d", "30d", "90d"] as const;
const TF_LABEL = { "24h": "Day", "7d": "Week", "30d": "Month", "90d": "90 days" };

type Signal = "sell" | "buy" | "unusual";
const SIGNAL_CHIPS: [Signal, string, string][] = [
  ["sell", "Sell", "Items you own that are high in their range or spiking"],
  ["buy", "Buy", "Items that sell often and are low in their range"],
  ["unusual", "Unusual", "Items that moved far more than they usually do"],
];

/** One table row: the trend data plus which signal lists surfaced it. */
type SignalRow = { row: TrendRow; signals: Set<Signal> };

type Col = "name" | "range" | "price" | "move" | "volume";
const CMP: Record<Col, (a: SignalRow, b: SignalRow) => number> = {
  name: (a, b) => a.row.display_name.localeCompare(b.row.display_name),
  range: (a, b) => a.row.range_pos - b.row.range_pos,
  price: (a, b) => (a.row.median_plat ?? 0) - (b.row.median_plat ?? 0),
  move: (a, b) => a.row.delta - b.row.delta,
  volume: (a, b) => a.row.volume - b.row.volume,
};

// Default order (no column chosen): biggest absolute move first — the screen's
// "what's happening" question.
function moveOrder(a: SignalRow, b: SignalRow): number {
  return (
    Math.abs(b.row.delta) - Math.abs(a.row.delta) ||
    a.row.display_name.localeCompare(b.row.display_name)
  );
}

function Change({ v }: { v: number }) {
  return <span className={v >= 0 ? "pos" : "neg"}>{pct(v)}</span>;
}

function HeatRowView({ row, scale }: { row: HeatRow; scale: number }) {
  const w = Math.min(50, (Math.abs(row.avg_delta) / scale) * 50);
  const pos = row.avg_delta >= 0;
  return (
    <div className="heatrow">
      <span className="hc">
        {CATEGORY_LABELS[row.category]} <small>{row.count}</small>
      </span>
      <span className="heatbar">
        <span className="zero" />
        <i
          style={{
            left: pos ? "50%" : `${50 - w}%`,
            width: `${w}%`,
            background: pos ? "var(--pos)" : "var(--neg)",
          }}
        />
      </span>
      <span className={clsx("hv", pos ? "pos" : "neg")}>{pct(row.avg_delta)}</span>
    </div>
  );
}

export function Trends({ onOpen }: { onOpen: (slug: string) => void }) {
  const [tf, setTf] = usePersisted<(typeof TFS)[number]>("wfit-trends-tf", "7d");
  const [outliers, setOutliers] = usePersisted<"1" | "0">("wfit-trends-outliers", "1");
  const [signalFilter, setSignalFilter] = usePersisted<Signal | "all">("wfit-trends-signal", "all");
  const excludeOutliers = outliers === "1";
  const { data, isLoading, isError } = useTrends(tf, excludeOutliers);
  const sort = useColumnSort<SignalRow, Col>("wfit-trends-sort", CMP, null);

  const search = usePageSearch();
  const { test } = useMemo(() => compileQuery(search, trendsSchema), [search]);

  // The three backend signal lists merge into one table; a row keeps every
  // signal it appears under (an owned spike can be both "sell" and "unusual").
  const merged = useMemo(() => {
    if (!data) return [];
    const by = new Map<string, SignalRow>();
    const add = (rows: TrendRow[], s: Signal) => {
      for (const r of rows) {
        const e = by.get(r.slug);
        if (e) e.signals.add(s);
        else by.set(r.slug, { row: r, signals: new Set([s]) });
      }
    };
    add(data.sell_signals, "sell");
    add(data.buy_candidates, "buy");
    add(data.unusual, "unusual");
    return [...by.values()];
  }, [data]);

  const view = useMemo(() => {
    const filtered = merged.filter(
      (e) => test(e.row) && (signalFilter === "all" || e.signals.has(signalFilter)),
    );
    return sort.sort ? sort.apply(filtered) : [...filtered].sort(moveOrder);
  }, [merged, test, signalFilter, sort.sort, sort.apply]);

  // Reset paging only when the filters change — not on the heartbeat refetch
  // that hands back fresh arrays every ~45-60s.
  const pageKey = `${tf}|${outliers}|${search}|${signalFilter}|${sort.sort ? sort.sort.key + sort.sort.dir : ""}`;
  const { visible, hasMore, shown, total, more } = usePaged(view, 25, pageKey);

  const breadth = useMemo(() => {
    let up = 0;
    let down = 0;
    for (const e of view) {
      if (e.row.delta > 0) up += 1;
      else if (e.row.delta < 0) down += 1;
    }
    return { up, down };
  }, [view]);

  if (isError)
    return <BlockStatus error text="Couldn't load market trends. Try again in a moment." />;
  if (isLoading || !data) return <BlockStatus text="Loading market trends…" />;

  const heatScale = Math.max(1, ...data.category_heat.map((h) => Math.abs(h.avg_delta)));

  return (
    <>
      <div className="statband">
        <StatBox
          k="Prime market"
          v={<Change v={data.index_change} />}
          d={`${fmt(data.liquid_count)} items that sell often`}
        />
        <StatBox k="Rising" v={fmt(data.advancing)} />
        <StatBox k="Falling" v={fmt(data.declining)} />
        <StatBox
          k="Your portfolio"
          v={fmt(data.holdings_value)}
          unit="p"
          d={
            <>
              <Change v={data.holdings_change} /> in 7 days
            </>
          }
        />
        <StatBox k="Good to sell" v={fmt(data.sell_signal_count)} />
      </div>

      <div className="mh-chart">
        <MiniArea
          data={data.index_spark}
          w={1200}
          h={200}
          accent={data.index_change >= 0 ? "var(--pos)" : "var(--neg)"}
        />
      </div>

      {/* Signal controls: timeframe + signal-type filter + outlier clamp */}
      <div className="tools">
        {TFS.map((t) => (
          <Chip key={t} active={tf === t} onClick={() => setTf(t)}>
            {TF_LABEL[t]}
          </Chip>
        ))}
        <span className="sp" />
        {SIGNAL_CHIPS.map(([s, label, hint]) => (
          <Chip
            key={s}
            title={hint}
            active={signalFilter === s}
            onClick={() => setSignalFilter(signalFilter === s ? "all" : s)}
          >
            {label}
          </Chip>
        ))}
        <span className="mkt-sep" />
        <Chip
          active={excludeOutliers}
          title="Leaves out joke and typo prices, so they don't bend the index"
          onClick={() => setOutliers(excludeOutliers ? "0" : "1")}
        >
          Skip odd prices
        </Chip>
      </div>

      {/* The signal table — every mover in one sortable place */}
      <div className="tpanel">
        <table className="dtable trend-table">
          <thead>
            <tr>
              <SortTh<Col> label="Item" col="name" sort={sort.sort} onSort={sort.cycle} />
              <SortTh<Col> label="Range" col="range" sort={sort.sort} onSort={sort.cycle} />
              <th className="tt-spark">Trend</th>
              <SortTh<Col> label="Price" col="price" sort={sort.sort} onSort={sort.cycle} right />
              <SortTh<Col> label="Move" col="move" sort={sort.sort} onSort={sort.cycle} right />
              <SortTh<Col>
                label="Sold a day"
                col="volume"
                sort={sort.sort}
                onSort={sort.cycle}
                right
              />
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <TableStatus
                span={6}
                loading={false}
                error={false}
                emptyText="Nothing moving under the current filters."
              />
            ) : (
              visible.map((e) => (
                <tr key={e.row.slug} {...rowAction(() => onOpen(e.row.slug))}>
                  <td>
                    <ItemName
                      name={e.row.display_name}
                      thumb={e.row.thumbnail_url}
                      sub={
                        e.row.owned_qty > 0
                          ? `${e.row.owned_qty} owned`
                          : e.row.on_watchlist
                            ? "On watchlist"
                            : undefined
                      }
                      tags={
                        <>
                          {e.signals.has("sell") ? (
                            <span
                              className="itag itag-sell"
                              title="You own this and it is high in its range or spiking"
                            >
                              Sell
                            </span>
                          ) : null}
                          {e.signals.has("buy") ? (
                            <span
                              className="itag itag-buy"
                              title="Sells often and is low in its range"
                            >
                              Buy
                            </span>
                          ) : null}
                          {e.signals.has("unusual") ? (
                            <span
                              className="itag itag-unusual"
                              title="Moved far more than it usually does"
                            >
                              Unusual
                            </span>
                          ) : null}
                        </>
                      }
                    />
                  </td>
                  <td className="tt-range">
                    <RangeBar pos={e.row.range_pos} low={e.row.range_low} high={e.row.range_high} />
                  </td>
                  <td className="tt-spark">
                    <Spark data={e.row.spark} up={e.row.delta >= 0} />
                  </td>
                  <td className="r num">{fmt(e.row.median_plat)}p</td>
                  <td
                    className={clsx("r num", e.row.delta >= 0 ? "pos" : "neg")}
                    title={`${Math.abs(e.row.z).toFixed(1)} times its usual move`}
                  >
                    {pct(e.row.delta)}
                  </td>
                  <td className="r num muted">{fmt(e.row.volume)}</td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={6}>
                {fmt(view.length)} items, {breadth.up} up and {breadth.down} down
              </td>
            </tr>
          </tfoot>
        </table>
        {hasMore ? (
          <button type="button" className="btn load-more" onClick={more}>
            Show more ({shown} of {fmt(total)})
          </button>
        ) : null}
      </div>

      {/* Category heat — the sector map */}
      <div className="tpanel">
        <div className="tpanel-h">
          <h3>By category</h3>
        </div>
        {data.category_heat.map((h) => (
          <HeatRowView key={h.category} row={h} scale={heatScale} />
        ))}
      </div>
    </>
  );
}
