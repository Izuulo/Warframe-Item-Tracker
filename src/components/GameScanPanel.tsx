import { useState } from "react";
import {
  useGameScanApply,
  useGameScanConsent,
  useGameScanPreview,
  useGameScanRevoke,
  useGameScanStatus,
} from "../hooks/queries";
import { useEscape } from "../hooks/useEscape";
import type { ScanDiffRow } from "../lib/types";
import { Icon } from "./Icon";
import { Row, Section } from "./settings";
import { Scrim } from "./ui";

// The exact phrase the backend (gamescan::consent) requires. Kept in sync by hand.
const CONSENT_PHRASE = "I understand and accept the risk involved in using this functionality.";

export function errMessage(e: unknown): string {
  return typeof e === "string" ? e : e instanceof Error ? e.message : String(e);
}

const CHANGE: Record<string, [string, string]> = {
  added: ["New", "pos"],
  changed: ["Changed", "hot"],
  removed: ["Gone", "neg"],
};

/** The reviewable diff (added / changed / removed) before anything is written.
 *  Shared: opened from Settings' GameScanPanel and the topbar SyncNow button. */
export function ReviewPanel({ rows, onClose }: { rows: ScanDiffRow[]; onClose: () => void }) {
  const apply = useGameScanApply();
  // Everything checked by default; the scan is ground truth and the user vetted it.
  const [checked, setChecked] = useState<Record<string, boolean>>(
    Object.fromEntries(rows.map((r) => [r.slug, true])),
  );

  const selected = rows.filter((r) => checked[r.slug]);
  useEscape(onClose);

  return (
    <Scrim onClose={onClose}>
      <div className="modal" style={{ maxWidth: 760 }}>
        <div className="modal-h">
          <h2>Review game scan</h2>
          <span style={{ flex: 1 }} />
          <button type="button" className="x" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        <div style={{ overflow: "auto", minHeight: 0 }}>
          <table className="dtable">
            <thead>
              <tr>
                <th style={{ width: 32 }} />
                <th>Item</th>
                <th>Change</th>
                <th className="r">You have</th>
                <th className="r">In the game</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.slug}>
                  <td>
                    <input
                      type="checkbox"
                      checked={checked[r.slug] ?? false}
                      onChange={(e) => setChecked((c) => ({ ...c, [r.slug]: e.target.checked }))}
                    />
                  </td>
                  <td>{r.display_name}</td>
                  <td>
                    <span className={CHANGE[r.status]?.[1]}>
                      {CHANGE[r.status]?.[0] ?? r.status}
                    </span>
                    {r.source && r.source !== "de_scan" ? (
                      <span className="itag">
                        {r.source === "manual" ? "Added by hand" : "From listings"}
                      </span>
                    ) : null}
                  </td>
                  <td className="r">{r.current_qty}</td>
                  <td className="r">{r.status === "removed" ? "—" : r.scan_qty}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="modal-f">
          <div className="info">Items you added by hand are never removed by a scan.</div>
          <span className="sp" style={{ flex: 1 }} />
          {apply.isError ? (
            <span className="muted neg" style={{ marginRight: 8 }}>
              {errMessage(apply.error)}
            </span>
          ) : null}
          <button
            type="button"
            className="btn pri"
            disabled={apply.isPending || selected.length === 0}
            onClick={() =>
              apply.mutate(
                selected.map((r) => ({ slug: r.slug, scan_qty: r.scan_qty, ranks: r.ranks })),
                { onSuccess: onClose },
              )
            }
          >
            {apply.isPending
              ? "Saving…"
              : `Save ${selected.length} change${selected.length === 1 ? "" : "s"}`}
          </button>
        </div>
      </div>
    </Scrim>
  );
}

export function GameScanPanel() {
  const { data: status } = useGameScanStatus();
  const consent = useGameScanConsent();
  const revoke = useGameScanRevoke();
  const preview = useGameScanPreview();
  const [phrase, setPhrase] = useState("");
  const [diff, setDiff] = useState<ScanDiffRow[] | null>(null);

  const supported = status?.supported ?? false;
  const consented = status?.consented ?? false;
  const running = status?.warframe_running ?? false;

  const runScan = async () => {
    try {
      const rows = await preview.mutateAsync();
      setDiff(rows);
    } catch {
      /* error surfaced via preview.isError below */
    }
  };

  return (
    <Section title="Game scan" about="Beta">
      <Row
        label="Read what you own from the running game"
        hint={
          <>
            Reads the game's memory for your real counts.{" "}
            <b className="neg">
              This breaks DE's Terms of Service and could get your account banned.
            </b>{" "}
            Linux and Windows only.
          </>
        }
      >
        {!supported ? (
          <span
            className="muted"
            title="macOS doesn't let one app read another's memory, and Warframe has no Mac version."
          >
            Not available on macOS
          </span>
        ) : consented ? (
          <button
            type="button"
            className="btn"
            disabled={revoke.isPending}
            onClick={() => revoke.mutate()}
          >
            Turn off
          </button>
        ) : (
          <span className="muted">Off</span>
        )}
      </Row>

      {supported && !consented ? (
        <Row
          label="Accept the risk to turn it on"
          hint={
            <>
              Type exactly: <code>{CONSENT_PHRASE}</code>
            </>
          }
        >
          <input
            type="text"
            aria-label="The sentence, typed exactly"
            value={phrase}
            onChange={(e) => setPhrase(e.target.value)}
          />
          <button
            type="button"
            className="btn warn"
            disabled={phrase.trim() !== CONSENT_PHRASE || consent.isPending}
            onClick={() => consent.mutate(phrase, { onSuccess: () => setPhrase("") })}
          >
            I accept
          </button>
        </Row>
      ) : null}

      {supported && consented ? (
        <Row
          label="Scan now"
          hint={
            preview.isError ? (
              <span className="neg">{errMessage(preview.error)}</span>
            ) : running ? (
              "Warframe is running. You see every change before it is saved."
            ) : (
              "Start Warframe and log in first."
            )
          }
        >
          <button
            type="button"
            className="btn"
            disabled={!running || preview.isPending}
            onClick={runScan}
          >
            {preview.isPending ? "Scanning…" : "Scan"}
          </button>
        </Row>
      ) : null}

      {diff ? <ReviewPanel rows={diff} onClose={() => setDiff(null)} /> : null}
    </Section>
  );
}
