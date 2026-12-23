// Dashboard — the action-first overview. The top stays fixed (two ruled lines of
// facts); the rest is a user-customizable widget grid
// (HomeWidgetGrid) — add/remove/move/resize tiles, each a glanceable preview of a
// screen. Layout persists in localStorage.
import { Countdown } from "../components/Countdown";
import type { ScreenId } from "../components/Sidebar";
import { HomeWidgetGrid } from "../components/home/HomeWidgetGrid";
import { useSummary, useTrends, useWorldstate } from "../hooks/queries";
import { clsx, fmt, fmtK, msUntil, nextUtc, pct, syncedAgo } from "../lib/format";
import type { Summary, TrendsData, Worldstate } from "../lib/types";

type Nav = (s: ScreenId, opts?: { listingsTab?: "mine" | "recommended" }) => void;

function Fact({
  k,
  v,
  d,
  tone,
  title,
}: {
  k: string;
  v: React.ReactNode;
  d?: React.ReactNode;
  tone?: string | null;
  title?: string;
}) {
  return (
    <span className="fact" title={title}>
      <span className="k">{k}</span>
      <span className={clsx("v", tone)}>{v}</span>
      {d != null ? <span className="d">{d}</span> : null}
    </span>
  );
}

const upDown = (n: number | null | undefined) => (n == null ? null : n >= 0 ? "pos" : "neg");

/** The two ruled lines at the top: what you have, and what the game is doing. */
function Overview({
  summary,
  trends,
  ws,
  onNavigate,
}: {
  summary: Summary | undefined;
  trends: TrendsData | undefined;
  ws: Worldstate | undefined;
  onNavigate: Nav;
}) {
  // Liquidity = realizable / market ceiling, the app's core "how much is actually sellable".
  const liquid =
    summary && summary.total_plat > 0
      ? `${Math.round((summary.realizable_plat / summary.total_plat) * 100)}%`
      : "—";
  const change = summary?.portfolio_7d;

  const live = (ws?.fissures ?? []).filter((f) => msUntil(f.expiry) > 0);
  const ground = live.filter((f) => !f.is_storm);
  // If both Normal + Steel Path cascades are up, show the longer-lived one.
  const cascade = ground
    .filter((f) => /cascade/i.test(f.mission_type))
    .sort((a, b) => msUntil(b.expiry) - msUntil(a.expiry))[0];
  const omnia = ground
    .filter((f) => f.tier.toLowerCase() === "omnia")
    .sort((a, b) => msUntil(a.expiry) - msUntil(b.expiry))[0];
  const baro = ws?.baro;
  const baroHere = baro?.active ?? false;

  return (
    <div className="overview">
      <div className="facts">
        <Fact
          k="Portfolio"
          v={`${fmtK(summary?.realizable_plat)}p`}
          d={
            <>
              <span className={clsx(upDown(change))}>{change == null ? "—" : pct(change)}</span> in
              7 days, {fmtK(summary?.total_plat)}p at full price
            </>
          }
          title="What you would get by selling into today's buy orders, and what it would be worth if every piece sold at its usual price"
        />
        <Fact
          k="Sells right away"
          v={liquid}
          d={`${fmt(summary?.full_set_count)} full set${summary?.full_set_count === 1 ? "" : "s"}`}
        />
        <Fact
          k="Market"
          v={trends ? pct(trends.index_change) : "—"}
          tone={upDown(trends?.index_change)}
          d="in 30 days"
        />
        <Fact k="Hot items" v={fmt(summary?.hot_count)} d="rising in price" />
        <Fact k="Sold" v={`${fmtK(summary?.sold_7d)}p`} d="in 7 days" />
      </div>
      <button type="button" className="facts" onClick={() => onNavigate("rotation")}>
        <Fact
          k={cascade ? "Void Cascade" : "Next Omnia change"}
          v={cascade ? "Live" : <Countdown iso={omnia?.expiry} />}
          tone={cascade ? (cascade.is_hard ? "sp" : "pos") : null}
        />
        <Fact
          k={baroHere ? "Baro leaves in" : "Baro arrives in"}
          v={
            <Countdown
              iso={baro ? (baroHere ? baro.expiry : baro.activation) : null}
              warnMs={12 * 3_600_000}
              soonMs={2 * 3_600_000}
            />
          }
        />
        <Fact k="Daily reset" v={<Countdown iso={nextUtc(0)} />} />
        <Fact k="Fissures" v={live.length} />
        <Fact k="Prices updated" v={syncedAgo(summary?.last_synced ?? null)} />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Screen
// ---------------------------------------------------------------------------

export function Dashboard({
  onOpen,
  onNavigate,
}: {
  onOpen: (slug: string) => void;
  onNavigate: Nav;
}) {
  const { data: summary } = useSummary();
  const { data: ws } = useWorldstate();
  const { data: trends } = useTrends("30d");

  return (
    <>
      <Overview summary={summary} trends={trends} ws={ws} onNavigate={onNavigate} />
      <HomeWidgetGrid onOpen={onOpen} onNavigate={onNavigate} />
    </>
  );
}
