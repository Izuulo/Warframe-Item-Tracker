import { useMemo, useState } from "react";
import {
  useAddToBuyList,
  useAddWatch,
  useItemDetail,
  useItemOrders,
  useRecordSale,
  useRelicSources,
  useRemoveItem,
  useWfmAccount,
} from "../hooks/queries";
import { clsx, fmt, kindOf, pct } from "../lib/format";
import type { HistoryPoint } from "../lib/types";
import { openWiki } from "../lib/wiki";
import { VaultedTag } from "./ItemTags";
import { ListingForm } from "./ListingForm";
import { SidePanel } from "./SidePanel";
import { type Candle, CandleChart } from "./charts";
import { Fact } from "./ui";

const PANEL = { widthKey: "wfit.drawerWidth", min: 360, start: 440 };

const TF = ["24h", "7d", "30d", "90d"] as const;
const TF_LABEL = { "24h": "Day", "7d": "Week", "30d": "Month", "90d": "90 days" };
const TF_DAYS: Record<string, number> = { "24h": 2, "7d": 7, "30d": 30, "90d": 90 };

/** Reverse lookup: which relics drop this item (owned first). Renders nothing
 *  for items no relic drops — most of the catalog — so it costs one cached
 *  query and zero space in the common case. */
function RelicSourcesBox({ slug }: { slug: string }) {
  const { data: sources = [] } = useRelicSources(slug);
  if (sources.length === 0) return null;
  return (
    <div className="rankbox">
      <div className="rankbox-h">Drops from relics</div>
      <table className="dtable">
        <thead>
          <tr>
            <th>Relic</th>
            <th className="r" title="From an Intact to a Radiant relic">
              Chance
            </th>
            <th className="r">You own</th>
          </tr>
        </thead>
        <tbody>
          {sources.map((s) => (
            <tr key={`${s.tier}-${s.relic_name}`}>
              <td>
                <span className="nm">
                  {s.display_name}
                  {s.vaulted ? <VaultedTag /> : null}
                </span>
              </td>
              <td className="r num">
                {s.chance_intact != null ? `${s.chance_intact.toFixed(1)}%` : "—"}
                {" to "}
                {s.chance_radiant != null ? `${s.chance_radiant.toFixed(1)}%` : "—"}
              </td>
              <td className={clsx("r num", s.owned_qty === 0 && "muted")}>
                {s.owned_qty > 0 ? s.owned_qty : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const count = (n: number, what: string) => `${fmt(n)} ${what}${Math.round(n) === 1 ? "" : "s"}`;

const timeToSell = (days: number) => (days < 1 ? "within a day" : `in about ${count(days, "day")}`);

function whereInRange(pos: number): string {
  if (pos <= 0.25) return "now near the low";
  if (pos >= 0.75) return "now near the high";
  return "now in between";
}

/** A history row → candle, falling back to the median when OHLC is absent
 *  (older cached rows pre-date OHLC capture and draw as flat ticks). */
function toCandle(h: HistoryPoint): Candle | null {
  const close = h.close ?? h.median;
  if (close == null) return null;
  const open = h.open ?? close;
  return {
    o: open,
    c: close,
    h: h.high ?? Math.max(open, close),
    l: h.low ?? Math.min(open, close),
    v: h.volume ?? 0,
  };
}

export function Drawer({
  slug,
  onClose,
  onGoListings,
  onGoMarket,
}: {
  slug: string;
  onClose: () => void;
  // Navigate to the Listings screen (and close the drawer) so the user can
  // connect a session — drives the "Connect to list" CTA when none exists yet.
  onGoListings?: () => void;
  // Navigate to the Market screen with this item preselected (its live sellers).
  onGoMarket?: (slug: string) => void;
}) {
  const { data: item, isError } = useItemDetail(slug);
  const { data: orders } = useItemOrders(slug);
  const { data: account } = useWfmAccount();
  const [tf, setTf] = useState<(typeof TF)[number]>("90d");
  const [listing, setListing] = useState(false);
  const sell = useRecordSale();
  const watch = useAddWatch();
  const buy = useAddToBuyList();
  const remove = useRemoveItem();

  const candles = useMemo(() => {
    if (!item) return [];
    return item.history
      .slice(-TF_DAYS[tf])
      .map(toCandle)
      .filter((c): c is Candle => c != null);
  }, [item, tf]);

  const stats = useMemo(() => {
    if (candles.length === 0) return null;
    const hi = Math.max(...candles.map((c) => c.h));
    const lo = Math.min(...candles.map((c) => c.l));
    const cur = candles[candles.length - 1].c;
    const rangePos = hi > lo ? (cur - lo) / (hi - lo) : 0.5;
    const avgVol = candles.reduce((s, c) => s + c.v, 0) / candles.length;
    return { hi, lo, rangePos, avgVol };
  }, [candles]);

  if (!item) {
    return (
      <SidePanel
        {...PANEL}
        id={slug}
        title={isError ? "Couldn't load this item." : "Loading…"}
        onClose={onClose}
      />
    );
  }

  const owned = item.owned_qty > 0;
  const delta = item.delta_7d;
  const price = item.median_plat;
  // Mods/arcanes carry a rank-aware stack value; otherwise median × owned.
  const stack = item.value_plat ?? (price != null ? price * item.owned_qty : null);

  const dPerPlat = item.ducats != null && price ? item.ducats / price : null;

  return (
    <>
      <SidePanel
        {...PANEL}
        id={slug}
        title={item.display_name}
        sub={kindOf(item.part_type, item.category)}
        onClose={onClose}
      >
        <div className="price-row">
          {item.thumbnail_url ? <img src={item.thumbnail_url} alt="" /> : null}
          <div className="big num">
            {fmt(price)}
            <span className="u"> p</span>
          </div>
          <div className={clsx("num", delta == null ? "muted" : delta >= 0 ? "pos" : "neg")}>
            {delta == null ? "—" : `${pct(delta)} in 7 days`}
          </div>
        </div>

        <div className="chart">
          <div className="chart-tf">
            {TF.map((t) => (
              <button
                key={t}
                type="button"
                className="chip"
                aria-pressed={tf === t}
                onClick={() => setTf(t)}
              >
                {TF_LABEL[t]}
              </button>
            ))}
            <span className="sp" />
            <span className="malegend">
              <i className="ma7" /> 7-day <i className="ma30" /> 30-day average
            </span>
          </div>
          <CandleChart candles={candles} />
        </div>

        <div className="dgrid">
          <Fact
            k="Sellers ask"
            v={orders?.best_sell != null ? `${fmt(orders.best_sell)}p` : null}
            more={orders ? count(orders.sellers, "seller") : null}
          />
          <Fact
            k="Buyers pay"
            v={orders?.best_buy != null ? `${fmt(orders.best_buy)}p` : null}
            more={orders ? count(orders.buyers, "buyer") : null}
          />
          <Fact
            k="Lowest to highest"
            v={stats ? `${fmt(stats.lo)} to ${fmt(stats.hi)}p` : null}
            more={stats && stats.hi > stats.lo ? whereInRange(stats.rangePos) : null}
          />
          <Fact k="Sold a day" v={stats ? fmt(stats.avgVol) : null} />
          <Fact
            k="You own"
            v={fmt(item.owned_qty)}
            more={owned && stack != null ? `worth ${fmt(stack)}p` : null}
          />
          {item.ducats != null ? (
            <Fact
              k="Ducats"
              v={fmt(item.ducats)}
              more={
                dPerPlat == null
                  ? null
                  : `${dPerPlat.toFixed(1)} per plat${dPerPlat >= 10 ? ", good value" : ""}`
              }
            />
          ) : null}
          {item.realizable_plat != null && owned ? (
            <Fact
              k="If you sell them all"
              v={`${fmt(item.realizable_plat)}p`}
              more={item.days_to_sell != null ? timeToSell(item.days_to_sell) : null}
            />
          ) : null}
          {item.confidence ? (
            <Fact
              k="Price certainty"
              v={<span className="cap">{item.confidence}</span>}
              more={item.volume_7d != null ? `${fmt(item.volume_7d)} sold in 7 days` : null}
            />
          ) : null}
          {item.sold_qty > 0 ? (
            <Fact k="You sold" v={fmt(item.sold_qty)} more={`for ${fmt(item.realized_plat)}p`} />
          ) : null}
        </div>

        {item.ranks.length > 0 ? (
          <div className="rankbox">
            <div className="rankbox-h">
              By rank{item.max_rank != null ? `, ${item.max_rank} is the highest` : ""}
            </div>
            <table className="dtable">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th className="r">Qty</th>
                  <th className="r">Price</th>
                  <th className="r">Value</th>
                </tr>
              </thead>
              <tbody>
                {item.ranks.map((rk) => (
                  <tr key={rk.rank}>
                    <td>
                      Rank {rk.rank}
                      {item.max_rank != null && rk.rank === item.max_rank ? (
                        <span className="muted"> (max)</span>
                      ) : null}
                    </td>
                    <td className="r num">{rk.qty}</td>
                    <td className="r num">{rk.median != null ? `${fmt(rk.median)}p` : "—"}</td>
                    <td className="r num">
                      {rk.median != null ? `${fmt(rk.median * rk.qty)}p` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        <RelicSourcesBox slug={slug} />

        <div className="drawer-actions">
          {owned ? (
            <>
              <button
                type="button"
                className="btn pri"
                title="Takes one out of your inventory and adds it to Sold history"
                onClick={() => sell.mutate({ slug: item.slug })}
              >
                Sold one for {fmt(price)}p
              </button>
              {account?.has_session ? (
                <button
                  type="button"
                  className="btn"
                  title="Post a sell order on warframe.market"
                  onClick={() => setListing(true)}
                >
                  List for sale
                </button>
              ) : (
                <button
                  type="button"
                  className="btn"
                  title="Sign in to warframe.market on Listings first"
                  onClick={() => onGoListings?.()}
                >
                  Connect to list
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              className="btn pri"
              onClick={() => buy.mutate({ slug: item.slug })}
            >
              Add to buy list
            </button>
          )}
          <button
            type="button"
            className="btn text"
            disabled={item.on_watchlist}
            onClick={() =>
              watch.mutate({
                slug: item.slug,
                target: price != null ? Math.round(price * 0.9) : undefined,
              })
            }
          >
            {item.on_watchlist ? "On your watchlist" : "Add to watchlist"}
          </button>
          {onGoMarket ? (
            <button
              type="button"
              className="btn text"
              title="See who sells it"
              onClick={() => onGoMarket(item.slug)}
            >
              Market
            </button>
          ) : null}
          <button type="button" className="btn text" onClick={() => openWiki(item.display_name)}>
            Wiki
          </button>
          {owned ? (
            <button
              type="button"
              className="btn text warn"
              title="Remove it from your inventory"
              onClick={() => {
                remove.mutate(item.slug);
                onClose();
              }}
            >
              Remove
            </button>
          ) : null}
        </div>
      </SidePanel>
      {listing ? <ListingForm slug={item.slug} onClose={() => setListing(false)} /> : null}
    </>
  );
}
