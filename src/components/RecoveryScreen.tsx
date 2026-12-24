// Shown instead of the app when startup failed (corrupt DB / failed migration).
// Deliberately self-contained: no React Query, no AppState-backed commands —
// only the recovery command surface, which works without backend state.
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useState } from "react";
import { recoveryBackupDb, recoveryResetDb } from "../lib/api";
import { WindowControls } from "./WindowControls";

export function RecoveryScreen({ error, dbPath }: { error: string; dbPath: string | null }) {
  const [backedUpTo, setBackedUpTo] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(false);

  const backup = async () => {
    setBusy(true);
    setActionError(null);
    try {
      setBackedUpTo(await recoveryBackupDb());
    } catch (e) {
      setActionError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setBusy(true);
    setActionError(null);
    try {
      await recoveryResetDb(); // moves the DB aside + restarts; won't resolve
    } catch (e) {
      setActionError(String(e));
      setBusy(false);
    }
  };

  return (
    <div className="win">
      <div className="topbar" data-tauri-drag-region />
      <WindowControls />
      <div className="recovery">
        <section className="tpanel recovery-panel">
          <div className="tpanel-h">
            <h3>WFIT can't open its database</h3>
          </div>
          <div className="recovery-body">
            <p>
              Your data has <b>not</b> been changed. Make a backup first, then start over with an
              empty database if you need to.
            </p>
            <pre className="recovery-err">{error}</pre>
            {dbPath ? (
              <p className="muted">
                Database: <span className="num">{dbPath}</span>
              </p>
            ) : null}
            <div className="recovery-actions">
              <button type="button" className="btn pri" disabled={busy} onClick={backup}>
                {busy && !armed ? "Backing up…" : "Back up"}
              </button>
              {armed ? (
                <>
                  <button type="button" className="btn warn" disabled={busy} onClick={reset}>
                    {busy ? "Working…" : "Start over now"}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={() => setArmed(false)}
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn warn"
                  disabled={busy}
                  onClick={() => setArmed(true)}
                >
                  Start over…
                </button>
              )}
              <button type="button" className="btn" onClick={() => getCurrentWindow().close()}>
                Quit
              </button>
            </div>
            {armed ? (
              <p className="muted">
                Nothing is deleted: the current file is renamed to{" "}
                <span className="num">wfit.sqlite.broken-…</span> and WFIT restarts empty.
              </p>
            ) : null}
            {backedUpTo ? <p className="recovery-ok num">Backed up to {backedUpTo}</p> : null}
            {actionError ? <p className="recovery-fail">{actionError}</p> : null}
          </div>
        </section>
      </div>
    </div>
  );
}
