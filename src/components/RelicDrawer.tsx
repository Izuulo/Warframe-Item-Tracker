// The relic drawer: per-refinement economics (squad-aware EV, radshare odds,
// refine-or-not ROI) + the full drop table with ownership. Opens from any row in
// the Relics browser; drop names click through to the item Drawer, which stacks
// on top (SidePanel).
import { useMemo, useState } from "react";
import { useRelicDetail, useSetRelicProtected, useSetRelicQty } from "../hooks/queries";
import { clsx, fmt } from "../lib/format";
import { usePersisted } from "../lib/persist";
import type { RelicRefinementInfo } from "../lib/types";
import { VaultedTag } from "./ItemTags";
import { SidePanel } from "./SidePanel";
import type { ScreenId } from "./Sidebar";
import { Chip } from "./ui";

/// Below the minimum the refinement table (6 columns + qty steppers) crushes and
/// wraps. Tables also scroll sideways past it.
const PANEL = { widthKey: "wfit.relicDrawerWidth", min: 480, start: 520 };

export function RelicDrawer({
  tier,
  name,
  onClose,
  onOpen,
  onNavigate,
}: {
  tier: string;
  name: string;
  onClose: () => void;
  onOpen: (slug: string) => void;
  onNavigate: (s: ScreenId, opts?: { focusSetSlug?: string }) => void;
}) {
  const [squadStr] = usePersisted("wfit-relic-squad", "1");
  const squad = Number(squadStr) || 1;
  const { data: d, isError } = useRelicDetail(tier, name, squad);
  const setQty = useSetRelicQty();
  const setProtected = useSetRelicProtected();
  const [chanceRef, setChanceRef] = useState<string | null>(null);

  const refinements = d?.refinements ?? [];
  // Chance column defaults to what you'd actually hold: the best owned
  // refinement, else Intact (falling back to whatever table exists).
  const shownRef =
    chanceRef ??
    [...refinements].reverse().find((r) => r.owned_qty > 0)?.refinement ??
    refinements[0]?.refinement ??
    "Intact";
  const chanceAt = (chances: { refinement: string; chance: number }[]) =>
    chances.find((c) => c.refinement === shownRef)?.chance ?? null;

  // The refine verdict: the refinement with the best plat-per-100-traces, if any
  // tier actually beats Intact.
  const verdict = useMemo(() => {
    const candidates = refinements.filter(
      (r): r is RelicRefinementInfo & { plat_per_100_traces: number } =>
        r.plat_per_100_traces != null,
    );
    if (candidates.length === 0) return null;
    const best = candidates.reduce((a, b) =>
      b.plat_per_100_traces > a.plat_per_100_traces ? b : a,
    );
    return best.plat_per_100_traces > 0 ? best : null;
  }, [refinements]);

  const id = `${tier} ${name}`;
  if (!d) {
    return (
      <SidePanel
        {...PANEL}
        id={id}
        title={id}
        sub={isError ? "Couldn't load this relic." : "Loading…"}
        onClose={onClose}
      />
    );
  }

  const owned = d.stacks.reduce((s, x) => s + x.qty, 0);

  return (
    <SidePanel
      {...PANEL}
      id={id}
      title={
        <>
          {d.display_name}
          {d.vaulted ? <VaultedTag /> : null}
          {d.aya ? (
            <span
              className="itag itag-aya"
              title="In Varzia's current Prime Resurgence stock, for Aya"
            >
              Aya
            </span>
          ) : null}
        </>
      }
      sub={
        <>
          {d.tier} relic, you own {fmt(owned)}
          {squad > 1 ? `, best of ${squad} in a radshare` : ""}
        </>
      }
      onClose={onClose}
    >
      <div className="panel-acts">
        <Chip
          active={d.protected}
          onClick={() =>
            setProtected.mutate({ tier: d.tier, name: d.relic_name, protected: !d.protected })
          }
        >
          {d.protected ? "Protected" : "Protect from cracking"}
        </Chip>
      </div>

      {/* Per-refinement economics. Requiem relics may list only Intact. */}
      <div className="rankbox">
        <div className="rankbox-h">By refinement</div>
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard-scrollable overflow region */}
        <div className="rd-scroll" tabIndex={0}>
          <table className="dtable rd-ref">
            <thead>
              <tr>
                <th>Refinement</th>
                <th className="r">Owned</th>
                <th className="r">Per crack</th>
                <th className="r">Ducats</th>
                <th className="r">Rare</th>
                <th className="r" title="Platinum gained over Intact for every 100 traces spent">
                  Per 100 traces
                </th>
              </tr>
            </thead>
            <tbody>
              {refinements.map((r) => (
                <tr key={r.refinement}>
                  <td>{r.refinement}</td>
                  <td className="r num">
                    <span className="qty-step">
                      <button
                        type="button"
                        className="qb"
                        title="Remove one"
                        disabled={r.owned_qty === 0}
                        onClick={() =>
                          setQty.mutate({
                            tier: d.tier,
                            name: d.relic_name,
                            refinement: r.refinement,
                            qty: r.owned_qty - 1,
                          })
                        }
                      >
                        −
                      </button>
                      <b>×{r.owned_qty}</b>
                      <button
                        type="button"
                        className="qb"
                        title="Add one"
                        onClick={() =>
                          setQty.mutate({
                            tier: d.tier,
                            name: d.relic_name,
                            refinement: r.refinement,
                            qty: r.owned_qty + 1,
                          })
                        }
                      >
                        +
                      </button>
                    </span>
                  </td>
                  <td className="r num">
                    {fmt(Math.round(r.ev_plat))}p
                    {squad > 1 ? (
                      <span className="muted"> ({fmt(Math.round(r.ev_solo))} solo)</span>
                    ) : null}
                  </td>
                  <td className="r num ducat">{fmt(Math.round(r.ducat_ev))}</td>
                  <td className="r num">{(r.p_rare * 100).toFixed(1)}%</td>
                  <td
                    className={clsx(
                      "r num",
                      r.plat_per_100_traces != null && (r.plat_per_100_traces > 0 ? "pos" : "neg"),
                    )}
                  >
                    {r.plat_per_100_traces != null ? fmt1(r.plat_per_100_traces) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="panel-note">
          {verdict
            ? `Refining to ${verdict.refinement} pays best: +${fmt1(
                verdict.ev_delta ?? 0,
              )}p for ${verdict.trace_cost} traces.`
            : refinements.length > 1
              ? "Not worth refining at current prices."
              : null}
        </div>
      </div>

      {/* Drop table with ownership; names open the item Drawer on top. */}
      <div className="rankbox">
        <div className="rankbox-h">
          Drops
          <span className="rd-refsel">
            {refinements.map((r) => (
              <Chip
                key={r.refinement}
                active={shownRef === r.refinement}
                onClick={() => setChanceRef(r.refinement)}
              >
                {r.refinement}
              </Chip>
            ))}
          </span>
        </div>
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard-scrollable overflow region */}
        <div className="rd-scroll" tabIndex={0}>
          <table className="dtable rd-drops">
            <thead>
              <tr>
                <th>Drop</th>
                <th className="r">Chance</th>
                <th className="r">Plat</th>
                <th className="r">Ducats</th>
                <th className="r">You own</th>
              </tr>
            </thead>
            <tbody>
              {d.drops.map((drop) => {
                const chance = chanceAt(drop.chances);
                return (
                  <tr key={drop.reward_name} className={clsx((drop.wanted || drop.set) && "hot")}>
                    <td>
                      <span className="cd-mark">{drop.set ? "◆" : drop.wanted ? "★" : ""}</span>
                      {drop.reward_slug ? (
                        <button
                          type="button"
                          className={clsx("crk-link", drop.rare && "rt-rare")}
                          onClick={() => onOpen(drop.reward_slug as string)}
                        >
                          {drop.reward_name}
                        </button>
                      ) : (
                        <span className={clsx("cd-nm", drop.rare && "rt-rare")}>
                          {drop.reward_name}
                        </span>
                      )}
                      {drop.rare ? <span className="itag rt-rare">Rare</span> : null}
                      {drop.set && drop.set_slug ? (
                        <button
                          type="button"
                          className="crk-setlink"
                          title="Completes a one-away set — go to it"
                          onClick={() =>
                            onNavigate("sets", { focusSetSlug: drop.set_slug as string })
                          }
                        >
                          Go to set
                        </button>
                      ) : null}
                    </td>
                    <td className="r num">{chance != null ? `${chance.toFixed(1)}%` : "—"}</td>
                    <td className="r num">{drop.plat != null ? `${fmt(drop.plat)}p` : "—"}</td>
                    <td className="r num ducat">{drop.ducats != null ? fmt(drop.ducats) : "—"}</td>
                    <td className={clsx("r num", drop.owned_qty === 0 && "muted")}>
                      {drop.owned_qty > 0 ? `×${drop.owned_qty}` : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </SidePanel>
  );
}

// One-decimal formatting for EV deltas (fmt rounds to integers).
function fmt1(v: number): string {
  return (Math.round(v * 10) / 10).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  });
}
