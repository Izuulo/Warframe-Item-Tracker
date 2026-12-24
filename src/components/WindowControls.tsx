import { getCurrentWindow } from "@tauri-apps/api/window";

// Minimize / maximize / close for the frameless window (decorations:false in
// tauri.conf.json). They stay in the window's top-right corner, over whatever is
// below them; the rows beside them are the drag regions.
const win = getCurrentWindow();

export function WindowControls() {
  return (
    <div className="win-ctl">
      <button type="button" title="Minimize" onClick={() => win.minimize()}>
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2 6h8" />
        </svg>
      </button>
      <button type="button" title="Maximize" onClick={() => win.toggleMaximize()}>
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <rect x="2.2" y="2.2" width="7.6" height="7.6" rx="1.6" />
        </svg>
      </button>
      <button type="button" className="close" title="Close" onClick={() => win.close()}>
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
        </svg>
      </button>
    </div>
  );
}
