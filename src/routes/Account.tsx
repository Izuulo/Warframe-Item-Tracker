import { open as openExternal } from "@tauri-apps/plugin-shell";
import { useMemo, useState } from "react";
// Account screen: who you are and what you hold, above five tabs (Overview, Resources,
// Armory, Codex, Stats). Overview is built from your recorded sales, so it works without
// a game scan; the rest read the last scan. Overview, Resources and Armory are listing
// tabs wired to the topbar search.
import { Dropdown } from "../components/Dropdown";
import { Icon } from "../components/Icon";
import type { ScreenId } from "../components/Sidebar";
import {
  BlockStatus,
  Chip,
  ItemName,
  SortTh,
  StatBox,
  TableStatus,
  rowAction,
} from "../components/ui";
import {
  useAccountArsenal,
  useAccountCodex,
  useAccountProfile,
  useAccountResources,
  useAccountScan,
  useGameScanStatus,
  useSales,
  useWfmAccount,
} from "../hooks/queries";
import { useColumnSort } from "../hooks/useTable";
import { CATEGORY_LABELS, clsx, fmt, fmtK, relativeDay } from "../lib/format";
import { usePersistedJSON } from "../lib/persist";
import { usePageSearch } from "../lib/searchContext";
import { compileQuery } from "../lib/searchQuery";
import { arsenalSchema, resourcesSchema, soldSchema } from "../lib/searchSchemas";
import type { AccountProfile, GearRow, ResourceRow, SaleRow } from "../lib/types";

type OpenFn = (slug: string) => void;
type NavFn = (s: ScreenId) => void;

const TABS = [
  ["overview", "Overview"],
  ["resources", "Resources"],
  ["armory", "Armory"],
  ["codex", "Codex"],
  ["stats", "Stats"],
] as const;
type TabId = (typeof TABS)[number][0];

const CAT_LABEL: Record<string, string> = {
  warframe: "Warframes",
  primary: "Primaries",
  secondary: "Secondaries",
  melee: "Melee",
  companion: "Companions",
  archwing: "Archwing",
  necramech: "Necramechs",
  amp: "Amps",
  special: "Special",
  railjack: "Railjack",
};
const ARSENAL_CATS = [
  "warframe",
  "primary",
  "secondary",
  "melee",
  "companion",
  "archwing",
  "necramech",
] as const;

// --------------------------------------------------------------------------- shell

export function Account({ onOpen, onNavigate }: { onOpen: OpenFn; onNavigate: NavFn }) {
  const [tab, setTab] = usePersistedJSON<TabId>("account.tab", "overview");
  const { data: profile } = useAccountProfile();
  const { data: wfm } = useWfmAccount();
  const { data: status } = useGameScanStatus();
  const scan = useAccountScan();

  const p = profile?.has_data ? profile : null;
  const canScan = (status?.supported && status?.consented && status?.warframe_running) ?? false;
  const name = wfm?.username ?? profile?.equipped_glyph_name ?? "Tenno";

  const tabs = TABS.map(([id, label]) => (
    <Chip key={id} active={tab === id} onClick={() => setTab(id)}>
      {label}
    </Chip>
  ));

  return (
    <>
      <div className="acc-head">
        <h2>{name}</h2>
        {p ? <span className="muted">{about(p)}</span> : null}
        <span className="sp" />
        {/* The URL takes the profile *slug*, not the in-game name — /profile/<name>
            404s for anyone whose name isn't already its own slug. */}
        {wfm?.slug ? (
          <button
            type="button"
            className="btn text"
            onClick={() => openExternal(`https://warframe.market/profile/${wfm.slug}`)}
          >
            warframe.market profile
          </button>
        ) : (
          <button type="button" className="btn text" onClick={() => onNavigate("settings")}>
            Connect warframe.market
          </button>
        )}
        <button
          type="button"
          className="btn"
          disabled={!canScan || scan.isPending}
          onClick={() => scan.mutate()}
          title={
            canScan
              ? "Reads your account, relics and Nightwave progress from the running game"
              : "Start Warframe first, and allow the game scan in Settings"
          }
        >
          {scan.isPending ? "Scanning…" : "Scan account"}
        </button>
      </div>
      {scan.isError ? (
        <div className="acc-err neg">
          {(scan.error as Error)?.message ?? "The scan didn't work. Try again."}
        </div>
      ) : null}

      {p ? (
        <div className="statband">
          <StatBox k="Platinum" v={fmt(p.platinum)} unit="p" />
          <StatBox k="Credits" v={fmt(p.credits)} />
          <StatBox k="Endo" v={fmt(p.endo)} />
          <StatBox k="Regal Aya" v={fmt(p.regal_aya)} />
          <StatBox k="Trades left today" v={p.trades_remaining} />
        </div>
      ) : null}

      {tab === "overview" ? (
        <Overview tabs={tabs} onOpen={onOpen} onNavigate={onNavigate} />
      ) : !p ? (
        <>
          <div className="tools">{tabs}</div>
          <div className="empty">
            Nothing here before the first scan. Start Warframe, then press <b>Scan account</b>.
            {status?.consented ? null : (
              <p>
                <button type="button" className="btn" onClick={() => onNavigate("settings")}>
                  Allow the game scan in Settings
                </button>
              </p>
            )}
          </div>
        </>
      ) : tab === "resources" ? (
        <ResourcesTab tabs={tabs} onOpen={onOpen} />
      ) : tab === "armory" ? (
        <ArmoryTab tabs={tabs} onOpen={onOpen} />
      ) : tab === "codex" ? (
        <CodexTab tabs={tabs} />
      ) : (
        <StatsTab tabs={tabs} profile={p} />
      )}
    </>
  );
}

/** "Mastery rank 23, joined 2025 (505 days ago)" */
function about(p: AccountProfile): string {
  const mr = p.mastery_rank;
  const rank = mr > 30 ? `Legendary rank ${mr - 30}` : `Mastery rank ${mr}`;
  if (!p.created) return rank;
  const joined = new Date(p.created);
  const days = Math.max(0, Math.floor((Date.now() - joined.getTime()) / 86_400_000));
  return `${rank}, joined ${joined.getFullYear()} (${fmt(days)} days ago)`;
}

/** Every tab puts its own filters behind the tab names, in the same row. */
interface TabProps {
  tabs: React.ReactNode;
}

// --------------------------------------------------------------------------- Overview

const SPANS = [
  [1, "Today"],
  [7, "7 days"],
  [30, "30 days"],
] as const;

function Overview({ tabs, onOpen, onNavigate }: TabProps & { onOpen: OpenFn; onNavigate: NavFn }) {
  const { data: sales = [], isLoading, isError } = useSales();
  const [days, setDays] = usePersistedJSON<number>("account.span", 7);
  const search = usePageSearch();
  const { test } = useMemo(() => compileQuery(search, soldSchema), [search]);
  const filtered = useMemo(() => sales.filter(test), [sales, test]);

  const { sort, cycle, apply } = useColumnSort<SaleRow, "id" | "unit" | "when">(
    "account.trades.sort",
    {
      id: (a, b) => a.id - b.id,
      unit: (a, b) => (a.plat_per_unit ?? 0) - (b.plat_per_unit ?? 0),
      when: (a, b) => +new Date(a.sold_at) - +new Date(b.sold_at),
    },
    { key: "id", dir: "desc" },
  );
  const sorted = useMemo(() => apply(filtered), [filtered, apply]);

  // Earned / sold over the chosen span: today since midnight, else the last N days.
  const { plat, qty } = useMemo(() => {
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    const from = days === 1 ? midnight.getTime() : Date.now() - days * 86_400_000;
    const sum = { plat: 0, qty: 0 };
    for (const s of sales) {
      if (new Date(s.sold_at).getTime() < from) continue;
      sum.plat += (s.plat_per_unit ?? 0) * s.qty;
      sum.qty += s.qty;
    }
    return sum;
  }, [sales, days]);

  return (
    <>
      <div className="tools">
        {tabs}
        <span className="sp" />
        {SPANS.map(([d, label]) => (
          <Chip key={d} active={days === d} onClick={() => setDays(d)}>
            {label}
          </Chip>
        ))}
        <span className="mkt-sep" />
        <button type="button" className="btn text sm" onClick={() => onNavigate("listings")}>
          New listing
        </button>
      </div>
      <div className="statband">
        <StatBox k="Platinum earned" v={fmt(plat)} unit="p" />
        <StatBox k="Items sold" v={fmt(qty)} />
        <StatBox k="Average sale" v={qty > 0 ? fmt(plat / qty) : "—"} unit={qty > 0 ? "p" : ""} />
      </div>
      <table className="dtable">
        <thead>
          <tr>
            <SortTh label="Trade" col="id" sort={sort} onSort={cycle} />
            <th>Item</th>
            <th>Type</th>
            <SortTh label="Price" col="unit" sort={sort} onSort={cycle} right />
            <th className="r" title="Against the market price on the day of the sale">
              Over market
            </th>
            <SortTh label="Sold" col="when" sort={sort} onSort={cycle} right />
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 ? (
            <TableStatus
              span={6}
              loading={isLoading}
              error={isError}
              emptyText={
                sales.length === 0
                  ? "No sales yet. They show up here when you press Sold one on an item."
                  : "Nothing matches your search."
              }
            />
          ) : (
            sorted.map((t) => {
              const vs =
                t.market_median_at_sale_time != null
                  ? (t.plat_per_unit ?? 0) - t.market_median_at_sale_time
                  : null;
              return (
                <tr key={t.id} {...rowAction(() => onOpen(t.slug))}>
                  <td className="muted num">{t.id}</td>
                  <td>
                    <ItemName
                      name={t.display_name}
                      thumb={t.thumbnail_url}
                      sub={t.qty > 1 ? `${t.qty} sold` : undefined}
                    />
                  </td>
                  <td className="muted">{CATEGORY_LABELS[t.category] ?? t.category}</td>
                  <td className="r num">{fmt((t.plat_per_unit ?? 0) * t.qty)}p</td>
                  <td className={clsx("r num", !vs ? "muted" : vs > 0 ? "pos" : "neg")}>
                    {vs == null ? "—" : `${vs > 0 ? "+" : ""}${fmt(vs)}p`}
                  </td>
                  <td className="r when">{relativeDay(t.sold_at)}</td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </>
  );
}

// --------------------------------------------------------------------------- Resources

function ResourcesTab({ tabs, onOpen }: TabProps & { onOpen: OpenFn }) {
  const { data: rows = [], isLoading, isError } = useAccountResources();
  const [pinned, setPinned] = usePersistedJSON<string[]>("account.resources.pinned", []);
  const search = usePageSearch();
  const { test } = useMemo(() => compileQuery(search, resourcesSchema), [search]);
  const filtered = useMemo(() => rows.filter(test), [rows, test]);
  const { sort, cycle, apply } = useColumnSort<ResourceRow, "name" | "count">(
    "account.resources.sort",
    {
      name: (a, b) => a.display_name.localeCompare(b.display_name),
      count: (a, b) => a.count - b.count,
    },
    { key: "count", dir: "desc" },
  );
  const sorted = useMemo(() => apply(filtered), [filtered, apply]);

  const byKey = useMemo(() => new Map(rows.map((r) => [r.unique_name, r])), [rows]);
  const kept = pinned.flatMap((key) => byKey.get(key) ?? []);
  const toggle = (key: string) =>
    setPinned((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]));

  return (
    <>
      <div className="tools">{tabs}</div>
      {kept.length > 0 ? (
        <div className="acc-kept">
          {kept.map((r) => (
            <StatBox key={r.unique_name} k={r.display_name} v={fmtK(r.count)} />
          ))}
        </div>
      ) : null}
      <table className="dtable">
        <thead>
          <tr>
            <SortTh label="Resource" col="name" sort={sort} onSort={cycle} />
            <th>Kind</th>
            <SortTh label="Owned" col="count" sort={sort} onSort={cycle} right />
            <th style={{ width: 56 }} />
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 ? (
            <TableStatus
              span={4}
              loading={isLoading}
              error={isError}
              emptyText="Nothing matches your search."
            />
          ) : (
            sorted.map((r) => {
              const on = pinned.includes(r.unique_name);
              return (
                <tr
                  key={r.unique_name}
                  {...(r.slug ? rowAction(() => onOpen(r.slug as string)) : {})}
                >
                  <td>
                    <ItemName name={r.display_name} thumb={r.icon_url} />
                  </td>
                  <td className="muted cap">{r.kind}</td>
                  <td className="r num">{fmt(r.count)}</td>
                  <td className="r">
                    <button
                      type="button"
                      className={clsx("rm", on && "on")}
                      title={on ? "Stop keeping it at the top" : "Keep at the top"}
                      onKeyDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggle(r.unique_name);
                      }}
                    >
                      <Icon name="bookmark" />
                    </button>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </>
  );
}

// --------------------------------------------------------------------------- Armory

function ArmoryTab({ tabs, onOpen }: TabProps & { onOpen: OpenFn }) {
  const { data: rows = [], isLoading, isError } = useAccountArsenal();
  const [cat, setCat] = usePersistedJSON<string>("account.arsenal.cat", "all");
  const search = usePageSearch();
  const { test } = useMemo(() => compileQuery(search, arsenalSchema), [search]);
  const filtered = useMemo(
    () => rows.filter((r) => (cat === "all" || r.category === cat) && test(r)),
    [rows, cat, test],
  );
  const { sort, cycle, apply } = useColumnSort<GearRow, "name" | "rank">(
    "account.arsenal.sort",
    {
      name: (a, b) => a.display_name.localeCompare(b.display_name),
      rank: (a, b) => a.rank - b.rank,
    },
    { key: "name", dir: "asc" },
  );
  const sorted = useMemo(() => apply(filtered), [filtered, apply]);
  const cats = useMemo(() => {
    const has = new Set(rows.map((r) => r.category));
    return ARSENAL_CATS.filter((c) => has.has(c)).map((c) => [c, CAT_LABEL[c]] as const);
  }, [rows]);

  return (
    <>
      <div className="tools">
        {tabs}
        <span className="mkt-sep" />
        <Dropdown value={cat} options={[["all", "All gear"], ...cats]} onChange={setCat} />
        <span className="sp" />
        <span className="muted">{fmt(sorted.length)} items</span>
      </div>
      <table className="dtable">
        <thead>
          <tr>
            <SortTh label="Item" col="name" sort={sort} onSort={cycle} />
            <th>Type</th>
            <SortTh label="Rank" col="rank" sort={sort} onSort={cycle} right />
            <th>Mastery</th>
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 ? (
            <TableStatus
              span={4}
              loading={isLoading}
              error={isError}
              emptyText="Nothing matches your search."
            />
          ) : (
            sorted.map((r) => (
              <tr
                key={`${r.category}:${r.unique_name}`}
                {...(r.slug ? rowAction(() => onOpen(r.slug as string)) : {})}
              >
                <td>
                  <ItemName name={r.display_name} thumb={r.icon_url} />
                </td>
                <td className="muted">{CAT_LABEL[r.category] ?? r.category}</td>
                <td className="r num">
                  {r.rank}
                  <span className="muted"> of {r.max_rank}</span>
                </td>
                <td className={r.mastered ? "pos" : "muted"}>{r.mastered ? "Mastered" : "—"}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </>
  );
}

// --------------------------------------------------------------------------- Codex + Stats

/** A share of something as a thin line. */
function Bar({ pct }: { pct: number }) {
  return (
    <span className="acc-bar">
      <i style={{ width: `${Math.min(100, pct)}%` }} />
    </span>
  );
}

/** Name and number pairs, several to a row. */
function Pairs({ title, rows }: { title: string; rows: [string, number][] }) {
  if (rows.length === 0) return null;
  return (
    <div className="tpanel">
      <div className="tpanel-h">
        <h3>{title}</h3>
      </div>
      <dl className="acc-pairs">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className="num">{fmt(v)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const share = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

function CodexTab({ tabs }: TabProps) {
  const { data: codex, isLoading, isError } = useAccountCodex();
  if (isLoading || isError || !codex)
    return (
      <>
        <div className="tools">{tabs}</div>
        <BlockStatus error={isError} text={isLoading || isError ? undefined : "Nothing yet."} />
      </>
    );

  return (
    <>
      <div className="tools">{tabs}</div>
      <div className="statband">
        <StatBox k="Complete" v={`${Math.round(share(codex.total_owned, codex.total_items))}%`} />
        <StatBox k="Owned" v={fmt(codex.total_owned)} d={`of ${fmt(codex.total_items)}`} />
        <StatBox k="Mastered" v={fmt(codex.total_mastered)} />
      </div>
      <table className="dtable cols acc-share">
        <tbody>
          {codex.categories.map((c) => {
            const pct = share(c.owned, c.total);
            return (
              <tr key={c.category}>
                <td>{CAT_LABEL[c.category] ?? c.category}</td>
                <td>
                  <Bar pct={pct} />
                </td>
                <td className="r num muted">
                  {c.owned} of {c.total}
                </td>
                <td className="r num">{Math.round(pct)}%</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <Pairs
        title="Lore fragments scanned"
        rows={codex.lore_scans.map((l) => [l.display_name, l.scans])}
      />
    </>
  );
}

function StatsTab({ tabs, profile: p }: TabProps & { profile: AccountProfile }) {
  const most = Math.max(1, ...p.syndicates.map((s) => Math.abs(s.standing)));
  const titled = p.syndicates.some((s) => s.title);
  // The game also counts nodes that no longer exist, so this can pass 100.
  const chart = Math.min(100, Math.round(share(p.nodes_completed, p.nodes_total)));
  return (
    <>
      <div className="tools">{tabs}</div>
      <div className="statband">
        <StatBox k="Missions cleared" v={fmt(p.total_missions)} />
        <StatBox k="Star chart" v={`${chart}%`} />
        <StatBox k="Mastery points" v={fmtK(p.total_mastery_points)} />
        <StatBox k="Login milestones" v={fmt(p.login_streak)} />
        <StatBox k="Focus today" v={fmtK(p.daily_focus)} />
        <StatBox k="Gifts left today" v={fmt(p.gifts_remaining)} />
      </div>
      <Pairs title="Intrinsics" rows={p.intrinsics.map((i) => [i.label, i.rank])} />
      {p.syndicates.length ? (
        <>
          <div className="tpanel-h">
            <h3>Syndicate standing</h3>
          </div>
          <table className="dtable cols acc-share">
            <tbody>
              {p.syndicates.map((s) => (
                <tr key={s.tag}>
                  <td>{s.label}</td>
                  <td>
                    <Bar pct={share(Math.abs(s.standing), most)} />
                  </td>
                  {titled ? <td className="r muted">{s.title}</td> : null}
                  <td className="r num">{fmt(s.standing)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
    </>
  );
}
