import { useMemo, useState } from "react";
import { Countdown, TierBadge } from "../components/Countdown";
import { BlockStatus, Chip, StatBox, rowAction } from "../components/ui";
import { useToggleVendorCheck, useWantedNow, useWorldstate } from "../hooks/queries";
import { clsx, dayTime, fmt, hhmm, msUntil, nextUtc } from "../lib/format";
import type {
  Arbitration,
  ArbitrationBlock,
  Fissure,
  Invasion,
  Nightwave,
  Sortie,
  Worldstate,
} from "../lib/types";

const TABS = [
  ["overview", "Overview"],
  ["fissures", "Fissures"],
] as const;
type TabId = (typeof TABS)[number][0];

const TIERS = ["All", "Lith", "Meso", "Neo", "Axi", "Requiem", "Omnia"] as const;
// Order for the next-change strip. Omnia last: it's the rotating Zariman type,
// the only place to crack relics in Void Cascade.
const FISSURE_TIERS = ["Lith", "Meso", "Neo", "Axi", "Requiem", "Omnia"] as const;

// World-cycle state → the color of its name.
const CYCLE_CC: Record<string, string> = {
  day: "var(--c-day)",
  night: "var(--c-night)",
  warm: "var(--c-warm)",
  cold: "var(--c-cold)",
  fass: "var(--c-fass)",
  vome: "var(--c-vome)",
  joy: "var(--c-joy)",
  anger: "var(--c-anger)",
  envy: "var(--c-envy)",
  sorrow: "var(--c-sorrow)",
  fear: "var(--c-fear)",
};

// ---------------------------------------------------------------------------
// Overview: what the world is doing right now, then the panels
// ---------------------------------------------------------------------------

/** The screen's most important answer first: is Void Cascade up, and when does that change? */
function WorldNow({ ws }: { ws: Worldstate }) {
  const live = ws.fissures.filter((f) => msUntil(f.expiry) > 0);
  const ground = live.filter((f) => !f.is_storm);
  // If both Normal + Steel Path cascades are up, show the longer-lived one.
  const cascade = ground
    .filter((f) => /cascade/i.test(f.mission_type))
    .sort((a, b) => msUntil(b.expiry) - msUntil(a.expiry))[0];
  const omnia = ground
    .filter((f) => f.tier.toLowerCase() === "omnia")
    .sort((a, b) => msUntil(a.expiry) - msUntil(b.expiry))[0];
  const focus = cascade ?? omnia;
  const steel = ground.filter((f) => f.is_hard).length;
  return (
    <>
      <div className="statband">
        <StatBox
          k="Void Cascade"
          v={<span className={cascade ? "pos" : undefined}>{cascade ? "Up now" : "Not up"}</span>}
          d={
            focus
              ? `${cascade ? "" : "Omnia is at "}${focus.node}${focus.is_hard ? ", Steel Path" : ""}`
              : "No Omnia fissure open"
          }
        />
        <StatBox
          k={cascade ? "Cascade ends in" : "Omnia changes in"}
          v={<Countdown iso={focus?.expiry} warnMs={15 * 60_000} soonMs={5 * 60_000} />}
        />
        <StatBox
          k="Open fissures"
          v={live.length}
          d={`${ground.length - steel} normal, ${steel} Steel Path, ${live.length - ground.length} storms`}
        />
        <StatBox k="Daily reset" v={<Countdown iso={nextUtc(0)} />} />
        <StatBox k="Weekly reset" v={<Countdown iso={nextUtc(0, 1)} />} />
      </div>
      <div className="statband cycles">
        {ws.cycles.map((c) => (
          <StatBox
            key={c.id}
            k={c.name}
            v={<span style={{ color: CYCLE_CC[c.state.toLowerCase()] }}>{c.state}</span>}
            d={<Countdown iso={c.expiry} fallback={c.time_left ?? "—"} />}
          />
        ))}
      </div>
    </>
  );
}

function Panel({
  title,
  about,
  ends,
  children,
}: {
  title: string;
  about?: React.ReactNode;
  ends?: string | null;
  children: React.ReactNode;
}) {
  return (
    <div className="tpanel">
      <div className="tpanel-h">
        <h3>{title}</h3>
        {about ? <span className="muted">{about}</span> : null}
        {ends ? (
          <span className="meta num">
            Ends in <Countdown iso={ends} />
          </span>
        ) : null}
      </div>
      {children}
    </div>
  );
}

function ArbitrationRow({ a, when }: { a: Arbitration; when?: string }) {
  return (
    <tr className={clsx(!when && "now")}>
      <td className="when num">{when ?? "Now"}</td>
      <td>{a.mission_type}</td>
      <td title={a.enemy ?? undefined}>{a.node}</td>
      <td>
        <TierBadge tier={a.tier} />
      </td>
      <td className="r when num">
        {when ? "in " : null}
        <Countdown iso={when ? a.activation : a.expiry} />
        {when ? null : " left"}
      </td>
    </tr>
  );
}

function ArbitrationPanel({ block }: { block: ArbitrationBlock | null }) {
  return (
    <Panel title="Arbitration">
      {!block ? (
        <div className="empty">The schedule can't be reached right now.</div>
      ) : (
        <table className="dtable cols arb">
          <thead>
            <tr>
              <th>Starts</th>
              <th>Mission</th>
              <th>Place</th>
              <th title="Community rating, S is best">Rating</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {block.current ? <ArbitrationRow a={block.current} /> : null}
            {block.upcoming.map((a) => (
              <ArbitrationRow key={a.activation} a={a} when={hhmm(a.activation)} />
            ))}
          </tbody>
          {block.notable.length > 0 ? (
            <tbody>
              <tr className="part">
                <th colSpan={5}>Best ones coming up</th>
              </tr>
              {block.notable.map((a) => (
                <ArbitrationRow key={a.activation} a={a} when={dayTime(a.activation)} />
              ))}
            </tbody>
          ) : null}
        </table>
      )}
    </Panel>
  );
}

/** Daily sortie and weekly archon hunt share one shape (the hunt has no modifiers). */
function SortiePanel({ title, data }: { title: string; data: Sortie | null }) {
  return (
    <Panel
      title={title}
      about={data ? [data.boss, data.faction].filter(Boolean).join(", ") : null}
      ends={data?.expiry}
    >
      {!data ? (
        <div className="empty">Not available right now.</div>
      ) : (
        <table className="dtable cols srt">
          <tbody>
            {data.missions.map((m, i) => (
              <tr key={`${m.node}-${i}`} title={m.modifier_desc ?? undefined}>
                <td>{m.mission_type}</td>
                <td>{m.node}</td>
                {m.modifier ? <td className="muted">{m.modifier}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

/** Active Nightwave challenges, biggest standing first. Player rank/standing
 *  is account data the worldstate doesn't carry, so it isn't shown. */
function NightwavePanel({ nw }: { nw: Nightwave | null }) {
  const toggle = useToggleVendorCheck();
  return (
    <Panel title="Nightwave" ends={nw?.expiry}>
      {!nw ? (
        <div className="empty">Not available right now. It fills in by itself later.</div>
      ) : (
        <table className="dtable cols nw">
          <tbody>
            {nw.challenges.map((c) => (
              <tr key={c.id} className={clsx(c.checked && "done")} title={c.desc ?? undefined}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={c.title}
                    checked={c.checked}
                    disabled={c.check_source === "scan"}
                    title={c.check_source === "scan" ? "Done, found by the game scan" : undefined}
                    onChange={() =>
                      toggle.mutate({
                        vendorKey: "nightwave_acts",
                        itemRef: c.id,
                        checked: !c.checked,
                      })
                    }
                  />
                </td>
                <td>{c.title}</td>
                <td className="muted">{c.is_daily ? "Daily" : c.is_elite ? "Elite" : "Weekly"}</td>
                <td className="r num">{fmt(c.reputation)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

/** Live invasions: where, who fights, both sides' rewards, attacker progress. */
function InvasionsPanel({ invasions }: { invasions: Invasion[] }) {
  const paid = invasions.some((i) => i.attacker_reward || i.defender_reward);
  return (
    <Panel title="Invasions">
      {invasions.length === 0 ? (
        <div className="empty">None right now.</div>
      ) : (
        <table className="dtable cols inv">
          <tbody>
            {invasions.slice(0, 6).map((i) => (
              <tr key={`${i.node}-${i.attacker_reward}-${i.defender_reward}`}>
                <td>{i.node}</td>
                <td className="muted">
                  {i.attacker} vs {i.defender}
                </td>
                {paid ? (
                  <td>{[i.attacker_reward, i.defender_reward].filter(Boolean).join(" or ")}</td>
                ) : null}
                <td className="r num">{Math.round(i.completion)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

// Wanted items (watchlist + missing set parts) farmable from a live reward source
// right now. Hidden entirely when nothing you want is currently available.
function WantedNowPanel({ onOpen }: { onOpen: (slug: string) => void }) {
  const { data: rows = [] } = useWantedNow();
  if (rows.length === 0) return null;
  return (
    <Panel title="Wanted items you can get now">
      <table className="dtable cols wn">
        <tbody>
          {rows.map((r, i) => (
            <tr key={`${r.slug}-${r.source_label}-${i}`} {...rowAction(() => onOpen(r.slug))}>
              <td>{r.display_name}</td>
              <td className="muted">{r.source_label}</td>
              <td className="r when num">{r.eta ? <Countdown iso={r.eta} /> : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

function OverviewTab({ ws, onOpen }: { ws: Worldstate; onOpen: (slug: string) => void }) {
  return (
    <>
      <WorldNow ws={ws} />
      <WantedNowPanel onOpen={onOpen} />
      <div className="rot-grid">
        <div>
          <ArbitrationPanel block={ws.arbitration} />
          <NightwavePanel nw={ws.nightwave} />
        </div>
        <div>
          <SortiePanel title="Sortie" data={ws.sortie} />
          <SortiePanel title="Archon Hunt" data={ws.archon_hunt} />
          <InvasionsPanel invasions={ws.invasions} />
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Fissures
// ---------------------------------------------------------------------------

/** One fissure group's table. `fixed` pins the column widths: the groups are separate
 *  tables, so without it each one auto-sizes and the columns drift out of line. */
function FissureTable({ title, rows }: { title: string; rows: Fissure[] }) {
  if (rows.length === 0) return null;
  return (
    <Panel title={title} about={rows.length}>
      <table className="dtable cols fiss">
        <thead>
          <tr>
            <th>Relic</th>
            <th>Mission</th>
            <th>Place</th>
            <th className="r">Time left</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((f, i) => (
            <tr key={`${f.node}-${i}`}>
              <td className={`tier-${f.tier.toLowerCase()}`}>{f.tier}</td>
              <td className={clsx(/cascade/i.test(f.mission_type) && "pos")}>{f.mission_type}</td>
              <td>{f.node}</td>
              <td className="r when num">
                <Countdown iso={f.expiry} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

function FissuresTab({ ws, tier }: { ws: Worldstate; tier: string }) {
  // Filtered/sorted only when the data or filters change (not every second);
  // expired fissures fall off on the next worldstate refetch (~45s).
  const fissures = useMemo(() => {
    return ws.fissures
      .filter(
        (f) =>
          msUntil(f.expiry) > 0 && // drop expired
          (tier === "All" || f.tier.toLowerCase() === tier.toLowerCase()),
      )
      .sort((a, b) => msUntil(a.expiry) - msUntil(b.expiry));
  }, [ws, tier]);

  // The three in-game fissure modes live in different menus, so split them:
  // Normal relic fissures, Steel Path (isHard), and Railjack "Void Storms" (isStorm).
  const groups = useMemo(
    () => ({
      normal: fissures.filter((f) => !f.is_hard && !f.is_storm),
      steel: fissures.filter((f) => f.is_hard && !f.is_storm),
      storm: fissures.filter((f) => f.is_storm),
    }),
    [fissures],
  );

  // Per-tier summary: how many are up and when the next one changes. Excludes
  // Railjack storms.
  const next = useMemo(() => {
    const live = ws.fissures.filter((f) => msUntil(f.expiry) > 0 && !f.is_storm);
    return FISSURE_TIERS.map((t) => {
      const of = live
        .filter((f) => f.tier.toLowerCase() === t.toLowerCase())
        .sort((a, b) => msUntil(a.expiry) - msUntil(b.expiry));
      return {
        tier: t,
        count: of.length,
        expiry: of[0]?.expiry ?? null,
        cascade: of.some((f) => /cascade/i.test(f.mission_type)),
      };
    });
  }, [ws]);

  return (
    <>
      <div className="statband">
        {next.map((n) => (
          <StatBox
            key={n.tier}
            k={n.tier}
            v={<Countdown iso={n.expiry} />}
            d={n.cascade ? "Void Cascade is up" : n.count ? `${n.count} open` : "None open"}
            dcls={n.cascade ? "pos" : undefined}
          />
        ))}
      </div>
      {fissures.length === 0 ? <BlockStatus text="No open fissures for this relic." /> : null}
      <FissureTable title="Normal" rows={groups.normal} />
      <FissureTable title="Steel Path" rows={groups.steel} />
      <FissureTable title="Railjack storms" rows={groups.storm} />
    </>
  );
}

// ---------------------------------------------------------------------------
// Screen
// ---------------------------------------------------------------------------

export function Rotation({ onOpen }: { onOpen: (slug: string) => void }) {
  const { data: ws, isLoading, isError, isFetching, refetch } = useWorldstate();
  const [tab, setTab] = useState<TabId>("overview");
  const [tier, setTier] = useState<string>("All");

  if (isLoading) return <div className="empty">Loading…</div>;
  if (isError || !ws)
    return (
      <div className="empty">
        <p>The world state can't be reached. Everything else still works offline.</p>
        <button type="button" className="btn" disabled={isFetching} onClick={() => refetch()}>
          {isFetching ? "Trying…" : "Try again"}
        </button>
      </div>
    );

  // Fissures normally come from DE's raw worldstate (authoritative, ≤~43s old);
  // warframestat only feeds the cycle bar + extras, and is the fissure fallback.
  const deVerified = ws.fissure_source === "de";

  // warframestat occasionally serves a frozen snapshot — but it now only feeds
  // the slow-moving extras (sortie/vendors/steel path); fissures AND cycles are
  // derived from DE directly. So an old snapshot is only worth a warning once
  // its own daily content has lapsed (sortie expired ⇒ the rest is suspect),
  // or when DE is also unreachable and everything leans on it.
  const sourceAgeMs = ws.source_timestamp ? -msUntil(ws.source_timestamp) : 0;
  const staleMins = Math.floor(sourceAgeMs / 60000);
  const sortieExpired = ws.sortie?.expiry != null && msUntil(ws.sortie.expiry) <= 0;
  const sourceStale = staleMins >= 15 && (!deVerified || sortieExpired);
  const staleFor = staleMins >= 120 ? `${Math.floor(staleMins / 60)}h` : `${staleMins}m`;

  return (
    <>
      <div className="tools">
        {TABS.map(([id, label]) => (
          <Chip key={id} active={tab === id} onClick={() => setTab(id)}>
            {label}
          </Chip>
        ))}
        {tab === "fissures" ? (
          <>
            <span className="mkt-sep" />
            {TIERS.map((t) => (
              <Chip key={t} active={tier === t} onClick={() => setTier(t)}>
                {t}
              </Chip>
            ))}
            <span className="sp" />
            <span className="muted">Updated {hhmm(ws.fetched_at)}</span>
          </>
        ) : null}
      </div>

      {sourceStale ? (
        <div className="ws-stale">
          {deVerified
            ? `Sortie and vendor info is ${staleFor} old and may be wrong. Fissures and world cycles are up to date.`
            : `All world info is ${staleFor} old, so fissures and cycles may be wrong. It updates by itself once the servers answer again.`}
        </div>
      ) : null}

      {tab === "overview" ? (
        <OverviewTab ws={ws} onOpen={onOpen} />
      ) : (
        <FissuresTab ws={ws} tier={tier} />
      )}
    </>
  );
}
