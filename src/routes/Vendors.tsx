import { useMemo } from "react";
import { Countdown } from "../components/Countdown";
import { BlockStatus, Chip, ItemName, rowAction } from "../components/ui";
import { useToggleVendorCheck, useVendorBoard, useVendorGroup } from "../hooks/queries";
import { clsx, fmt, fmtK } from "../lib/format";
import { usePersisted } from "../lib/persist";
import { usePageSearch } from "../lib/searchContext";
import { compileQuery } from "../lib/searchQuery";
import { vendorsSchema } from "../lib/searchSchemas";
import type { VendorIntelRow, VendorPanel } from "../lib/types";

// Each currency owns a color accent, a header label, and a short per-cell unit.
// The unit only renders in mixed-currency columns (Varzia: aya relics + regal-aya
// frames/packs — regal is the real-money currency, hence its own loud color).
// `compact` renders costs through fmtK (standing runs to six figures).
const CURRENCY: Record<string, { cls: string; label: string; unit: string; compact?: boolean }> = {
  ducats: { cls: "ducat", label: "ducats", unit: "ducats" },
  aya: { cls: "aya", label: "Aya", unit: "Aya" },
  regal_aya: { cls: "regal", label: "Regal Aya", unit: "Regal" },
  steel_essence: { cls: "essence", label: "Steel Essence", unit: "Essence" },
  cred: { cls: "cred", label: "creds", unit: "creds" },
  standing: { cls: "standing", label: "standing", unit: "standing", compact: true },
  live_heartcell: { cls: "heartcell", label: "Live Heartcells", unit: "Heartcells" },
  // "none" (the Circuit — earned, not bought) is deliberately unmapped:
  // no cost cell, no "pays X" header line.
};

// Vendor tab groups. "live" is the rotating worldstate board; the rest are
// static-registry groups served by get_vendor_group (Phase B/C add more).
const GROUPS: [string, string][] = [
  ["live", "Rotating"],
  ["syndicates", "Syndicates"],
  ["cetus", "Cetus"],
  ["fortuna", "Fortuna"],
  ["deimos", "Deimos"],
  ["hollvania", "Höllvania"],
];

/** Distinct row currencies, stable order (aya before regal). Falls back to the
 *  panel's primary currency when there's no stock to inspect (away vendors). */
function panelCurrencies(panel: VendorPanel): string[] {
  const seen = [...new Set(panel.rows.map((r) => r.currency))].filter((c) => CURRENCY[c]);
  return seen.length > 0 ? seen.sort() : [panel.currency];
}

/**
 * The Vendors board: a full-width spreadsheet. Each vendor is a column that
 * stretches to fill the screen; items run down the column as item, cost and a
 * checkbox, and empty cells keep drawing gridlines so the columns stay aligned.
 * Items you own auto-check; anything else is a manual tick. The cost is what the
 * vendor charges (the head of the column names the currency); click an item to
 * open its market drawer.
 */
export function Vendors({ onOpen }: { onOpen: (slug: string) => void }) {
  const [tab, setTab] = usePersisted<string>("wfit-vendors-tab", "live");
  const live = useVendorBoard();
  // Group tabs fetch lazily (enabled only when a static group is selected).
  const grp = useVendorGroup(tab === "live" ? "" : tab);
  const { data: panels, isLoading, isError } = tab === "live" ? live : grp;
  const search = usePageSearch();
  const { test } = useMemo(() => compileQuery(search, vendorsSchema), [search]);

  const body = () => {
    if (isLoading) return <BlockStatus text="Loading vendors…" />;
    if (isError || !panels)
      return (
        <BlockStatus
          error
          text="The world state can't be reached. Everything else still works offline."
        />
      );
    if (panels.length === 0) return <BlockStatus text="No vendors are active right now." />;

    const cols = panels.map((panel) => ({
      panel,
      rows: panel.rows.filter(test),
      mixed: panelCurrencies(panel).length > 1,
      // A lone picture isn't worth indenting a whole column for.
      pictures: panel.rows.filter((r) => r.thumbnail_url).length * 2 > panel.rows.length,
    }));
    const bodyRows = Math.max(1, ...cols.map((c) => c.rows.length));
    // Wide groups (six syndicates) keep a readable column floor and scroll
    // horizontally inside the grid instead of squeezing to slivers.
    const colMin = cols.length > 5 ? "260px" : "0";

    return (
      <div
        className="vgrid"
        style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(${colMin}, 1fr))` }}
      >
        {cols.map(({ panel }, ci) => (
          <VendorHead key={panel.key} panel={panel} last={ci === cols.length - 1} />
        ))}
        {Array.from({ length: bodyRows }, (_, r) =>
          cols.map(({ panel, rows, mixed, pictures }, ci) => (
            <VendorCell
              key={`${panel.key}:${r}`}
              panel={panel}
              row={rows[r]}
              rowIndex={r}
              rowCount={rows.length}
              showUnit={mixed}
              pictures={pictures}
              last={ci === cols.length - 1}
              onOpen={onOpen}
            />
          )),
        )}
        {cols.map(({ panel, rows }, ci) => (
          <VendorFoot
            key={`${panel.key}:foot`}
            panel={panel}
            rows={rows}
            last={ci === cols.length - 1}
          />
        ))}
      </div>
    );
  };

  return (
    <div className="vgrid-wrap">
      <div className="tools">
        {GROUPS.map(([id, label]) => (
          <Chip key={id} active={tab === id} onClick={() => setTab(id)}>
            {label}
          </Chip>
        ))}
      </div>
      {body()}
    </div>
  );
}

/** Sticky column footer: how many are ticked and what the rest would cost. Totals
 *  follow the topbar search — they describe the rows you can see. */
function VendorFoot({
  panel,
  rows,
  last,
}: {
  panel: VendorPanel;
  rows: VendorIntelRow[];
  last: boolean;
}) {
  const ticked = rows.filter((r) => r.checked).length;
  // Remaining spend, grouped per currency — Varzia's aya + regal totals must not
  // be summed into one number (different currencies, one of them real-money).
  const remaining = new Map<string, number>();
  for (const r of rows) {
    if (r.checked || r.cost == null) continue;
    remaining.set(r.currency, (remaining.get(r.currency) ?? 0) + r.cost);
  }
  const parts = [...remaining.entries()]
    .filter(([c, sum]) => sum > 0 && CURRENCY[c])
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([c, sum]) => {
      const cur = CURRENCY[c];
      return `${cur.compact ? fmtK(sum) : fmt(sum)} ${cur.unit}`;
    });
  const text = `${ticked} of ${rows.length}${
    parts.length > 0 ? `, ${parts.join(" + ")} to go` : ""
  }`;
  return (
    <div
      className={clsx("vfoot num", last && "lastcol")}
      title={rows.length > 0 ? text : undefined}
    >
      {rows.length > 0 ? text : null}
    </div>
  );
}

function VendorHead({ panel, last }: { panel: VendorPanel; last: boolean }) {
  const pays = panelCurrencies(panel).filter((c) => CURRENCY[c]);
  // "Varzia · Prime Resurgence": who it is, then what they run.
  const [who, what] = panel.name.split(" · ");
  const where = [what, panel.location ?? panel.character].filter(Boolean).join(", ");
  // Static-registry vendors have no rotation, so no countdown.
  const isStatic = panel.activation == null && panel.expiry == null;
  return (
    <div className={clsx("vhead", last && "lastcol")}>
      <div className="h1">
        <span className="hname">{who}</span>
        {pays.length === 1 ? (
          <span className={clsx("hpays", CURRENCY[pays[0]].cls)}>{CURRENCY[pays[0]].label}</span>
        ) : null}
      </div>
      {where ? (
        <div className="hmeta" title={where}>
          {where}
        </div>
      ) : null}
      {isStatic ? null : (
        <div className="hmeta num">
          {panel.active ? "Leaves in " : "Arrives in "}
          <Countdown
            iso={panel.active ? panel.expiry : panel.activation}
            warnMs={12 * 3_600_000}
            soonMs={2 * 3_600_000}
          />
        </div>
      )}
    </div>
  );
}

function VendorCell({
  panel,
  row,
  rowIndex,
  rowCount,
  showUnit,
  pictures,
  last,
  onOpen,
}: {
  panel: VendorPanel;
  row: VendorIntelRow | undefined;
  rowIndex: number;
  rowCount: number;
  showUnit: boolean;
  pictures: boolean;
  last: boolean;
  onOpen: (slug: string) => void;
}) {
  const toggle = useToggleVendorCheck();

  // Empty cell: keep the gridline, or show the away/no-stock note on the first row.
  if (!row) {
    const note =
      rowCount === 0 && rowIndex === 0
        ? panel.active
          ? "Nothing for sale"
          : "Not here yet"
        : null;
    return (
      <div className={clsx("vcell", "empty", last && "lastcol")}>
        {note ? <span className="awaynote">{note}</span> : null}
      </div>
    );
  }

  const cur = CURRENCY[row.currency] ?? CURRENCY[panel.currency];
  const owned = row.check_source === "owned";

  return (
    <div
      className={clsx(
        "vcell",
        row.checked && "checked",
        !panel.active && "away-col",
        last && "lastcol",
      )}
    >
      <div
        className={clsx("vcell-main", !row.slug && "static")}
        title={row.item}
        {...(row.slug ? rowAction(() => onOpen(row.slug as string)) : {})}
      >
        <ItemName
          noGlyph={!pictures}
          name={row.item}
          sub={row.rank != null ? `Rank ${row.rank}` : undefined}
          thumb={row.thumbnail_url}
          tags={
            <>
              {row.good_deal ? <span className="itag itag-deal">Deal</span> : null}
              {/* Eleanor's Coda rotation: progenitor bonus element + % */}
              {row.bonus ? <span className="itag itag-bonus num">{row.bonus}</span> : null}
              {owned && row.owned_qty > 1 ? (
                <span className="itag num">{row.owned_qty} owned</span>
              ) : null}
            </>
          }
        />
      </div>
      <span className={clsx("vcost num", cur?.cls)}>
        {row.cost != null ? (cur?.compact ? fmtK(row.cost) : fmt(row.cost)) : ""}
        {showUnit && row.cost != null && cur ? <span className="vunit">{cur.unit}</span> : null}
      </span>
      <input
        type="checkbox"
        checked={row.checked}
        disabled={owned}
        title={
          owned
            ? `You own ${row.owned_qty}`
            : row.checked
              ? "Bought. Click to clear"
              : "Mark as bought"
        }
        onClick={(e) => e.stopPropagation()}
        onChange={() =>
          toggle.mutate({ vendorKey: panel.key, itemRef: row.item_ref, checked: !row.checked })
        }
      />
    </div>
  );
}
