import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";
import { GameScanPanel } from "../components/GameScanPanel";
import { KeybindCapture } from "../components/KeybindCapture";
import type { ScreenId } from "../components/Sidebar";
import { NumberField, Row, Section, Seg, Switch } from "../components/settings";
import {
  useAppVersion,
  useBackupNow,
  useBackups,
  useCatalogRefresh,
  useClearSimulatedInventory,
  useDevDashboardUrl,
  useExcludedMinPlat,
  useExcludedMinPlatByCat,
  useExcludedRarities,
  useNotificationPrefs,
  useOpenDevDashboard,
  useOverlayPrefs,
  usePricesRefresh,
  useRebuildCache,
  useRecMinPrice,
  useRelicOcrPrefs,
  useSetExcludedMinPlat,
  useSetExcludedMinPlatByCat,
  useSetExcludedRarities,
  useSetNotificationPrefs,
  useSetOverlayPrefs,
  useSetRecMinPrice,
  useSetRelicOcrPrefs,
  useSetsRefresh,
  useSimulateInventory,
  useSummary,
  useUpdateGameData,
  useUpdateStatus,
  useWfmAccount,
} from "../hooks/queries";

// Categories that can have a per-category cheap-item floor.
const CAT_FLOORS: [string, string][] = [
  ["warframe", "Warframe"],
  ["weapon", "Weapon"],
  ["set", "Set"],
  ["mod", "Mod"],
  ["arcane", "Arcane"],
];
const RARITIES: [string, string][] = [
  ["common", "Common"],
  ["uncommon", "Uncommon"],
  ["rare", "Rare"],
  ["legendary", "Legendary"],
];
import { open as openExternal } from "@tauri-apps/plugin-shell";
import {
  installAppUpdate,
  openBackupsDir,
  restartApp,
  sendTestNotification,
  testRelicOverlay,
  triggerRelicCrack,
  wipeApp,
} from "../lib/api";
import { ago, clsx, fmtBytes } from "../lib/format";
import {
  FONTS,
  type Font,
  type Prefs,
  type Theme,
  loadPrefs,
  savePrefs,
  systemTimezone,
  timezoneOptions,
} from "../lib/prefs";
import { errorMessage, pushToast } from "../lib/toast";
import type {
  GameDataProgress,
  NotificationPrefs,
  OverlayPrefs,
  RelicOcrPrefs,
  UpdateProgress,
} from "../lib/types";
import { useHasWallpaper } from "../lib/wallpaper";

// Default while the pref query loads — matches the Rust `Default`.
const NOTIF_DEFAULTS: NotificationPrefs = {
  master_enabled: true,
  close_to_tray: true,
  s_tier_arbitration: true,
  void_cascade: true,
  vendor_arrival: true,
  daily_reset: false,
  weekly_reset: true,
  auto_check_updates: true,
};

/** Settings › About › Updates: check → install (with live download %) → restart.
 *  Windows never reaches the restart step — the installer exits the app itself.
 *  Installs that can't self-update (deb/rpm/bare binary) get a GitHub link. */
function UpdatesRow({ flash }: { flash?: boolean }) {
  const upd = useUpdateStatus();
  const [phase, setPhase] = useState<"idle" | "installing" | "done">("idle");
  const [prog, setProg] = useState<UpdateProgress | null>(null);
  useEffect(() => {
    const unProg = listen<UpdateProgress>("update-download-progress", (e) => setProg(e.payload));
    const unDone = listen("update-download-finished", () => setPhase("done"));
    return () => {
      unProg.then((f) => f());
      unDone.then((f) => f());
    };
  }, []);

  const s = upd.data;
  const install = async () => {
    setPhase("installing");
    try {
      await installAppUpdate(); // on Windows the installer exits the app inside this call
      setPhase("done");
    } catch (e) {
      pushToast(errorMessage(e));
      setPhase("idle");
      setProg(null);
    }
  };

  let body: React.ReactNode;
  if (phase === "installing") {
    const pct =
      prog?.total && prog.total > 0 ? `${Math.floor((prog.downloaded * 100) / prog.total)}%` : null;
    body = (
      <span className="muted num">
        Downloading… {pct ?? (prog ? fmtBytes(prog.downloaded) : "")}
      </span>
    );
  } else if (phase === "done") {
    body = (
      <button type="button" className="btn" onClick={() => restartApp()}>
        Restart now
      </button>
    );
  } else if (s?.update_available && s.in_place) {
    body = (
      <button type="button" className="btn" onClick={install}>
        Install v{s.latest_version}
      </button>
    );
  } else if (s?.update_available) {
    body = (
      <button
        type="button"
        className="btn"
        onClick={() =>
          openExternal("https://github.com/Izuulo/Warframe-Item-Tracker/releases/latest")
        }
      >
        Get v{s.latest_version} on GitHub
      </button>
    );
  } else {
    body = (
      <>
        {upd.isError ? (
          <span className="muted">Check failed</span>
        ) : s ? (
          <span className="muted">Up to date</span>
        ) : null}
        <button
          type="button"
          className="btn"
          disabled={upd.isFetching}
          onClick={() => upd.refetch()}
        >
          {upd.isFetching ? "Checking…" : "Check for updates"}
        </button>
      </>
    );
  }

  return (
    <Row
      label="Updates"
      hint="Windows and AppImage installs update in place. Others get a link to GitHub."
      flash={flash}
    >
      {body}
    </Row>
  );
}

function Notifications() {
  const { data } = useNotificationPrefs();
  const setPrefs = useSetNotificationPrefs();
  const [testing, setTesting] = useState(false);
  const prefs = data ?? NOTIF_DEFAULTS;
  // Always write the full blob (the backend stores one JSON object), merging the patch.
  const save = (patch: Partial<NotificationPrefs>) => setPrefs.mutate({ ...prefs, ...patch });
  // One switch per event, dimmed while desktop notifications are off.
  const Evt = (
    key: keyof Omit<NotificationPrefs, "master_enabled">,
    label: string,
    hint: string,
  ) => (
    <Row label={label} hint={hint} off={!prefs.master_enabled}>
      <Switch
        label={label}
        on={prefs[key]}
        disabled={!prefs.master_enabled}
        onChange={(on) => save({ [key]: on })}
      />
    </Row>
  );
  const doTest = async () => {
    setTesting(true);
    try {
      await sendTestNotification();
    } finally {
      setTesting(false);
    }
  };

  return (
    <Section title="Notifications">
      <Row
        label="Keep running in the tray"
        hint="Closing the window hides WFIT. Quit it from the tray icon."
      >
        <Switch
          label="Keep running in the tray"
          on={prefs.close_to_tray}
          onChange={(on) => save({ close_to_tray: on })}
        />
      </Row>
      {/* App-level background behavior like close-to-tray, not an OS toast —
          deliberately NOT gated by the master switch below. */}
      <Row label="Look for updates" hint="Once a day. Nothing installs without you.">
        <Switch
          label="Look for updates"
          on={prefs.auto_check_updates}
          onChange={(on) => save({ auto_check_updates: on })}
        />
      </Row>
      <Row label="Desktop notifications" hint="They also reach you while WFIT is in the tray.">
        <button type="button" className="btn text" disabled={testing} onClick={doTest}>
          {testing ? "Sending…" : "Send a test"}
        </button>
        <Switch
          label="Desktop notifications"
          on={prefs.master_enabled}
          onChange={(on) => save({ master_enabled: on })}
        />
      </Row>
      {Evt("s_tier_arbitration", "Good arbitrations", "When one rated S or A starts.")}
      {Evt("void_cascade", "Void Cascade", "When a Void Cascade fissure opens.")}
      {Evt("vendor_arrival", "Vendors", "When Baro Ki'Teer or Varzia arrives.")}
      {Evt("daily_reset", "Daily reset", "At 00:00 UTC.")}
      {Evt("weekly_reset", "Weekly reset", "Mondays at 00:00 UTC.")}
    </Section>
  );
}

// Default while the pref query loads — matches the Rust `Default`.
const OVERLAY_DEFAULTS: OverlayPrefs = {
  enabled: false,
  hotkey: "Alt+KeyC",
  duration_secs: 6,
};

// Linux/WebKitGTK userAgent contains "Linux"; show the platform caveat only there.
const IS_LINUX = typeof navigator !== "undefined" && /Linux/i.test(navigator.userAgent);

function Overlay() {
  const { data } = useOverlayPrefs();
  const setPrefs = useSetOverlayPrefs();
  const prefs = data ?? OVERLAY_DEFAULTS;
  // Always write the full blob (the backend stores one JSON object), merging the patch.
  const save = (patch: Partial<OverlayPrefs>) => setPrefs.mutate({ ...prefs, ...patch });

  return (
    <Section title="Void Cascade overlay">
      <Row
        label="Show it with a shortcut"
        hint="A small note over the game: is Void Cascade up, or when does Omnia change."
      >
        <Switch
          label="Void Cascade overlay"
          on={prefs.enabled}
          onChange={(on) => save({ enabled: on })}
        />
      </Row>
      <Row
        label="Shortcut"
        hint="Click, then press the keys. Use at least one of Ctrl, Alt, Shift or Super."
        off={!prefs.enabled}
      >
        <KeybindCapture value={prefs.hotkey} onChange={(hotkey) => save({ hotkey })} />
      </Row>
      <Row label="Stays on screen for" off={!prefs.enabled}>
        <NumberField
          label="Seconds on screen"
          value={prefs.duration_secs}
          unit="seconds"
          min={1}
          max={30}
          onSave={(n) => save({ duration_secs: n })}
        />
      </Row>
      {IS_LINUX ? (
        <p className="set-note">
          Run Warframe in <b>Borderless or Windowed Fullscreen</b>, or nothing can show over it.
          Shortcuts are unreliable on native Wayland. An X11 session works best.
        </p>
      ) : null}
    </Section>
  );
}

// Default while the pref query loads — matches the Rust `Default`.
const RELIC_OCR_DEFAULTS: RelicOcrPrefs = {
  enabled: false,
  hotkey: "Alt+KeyT",
  duration_secs: 10,
};

function RelicOcr() {
  const { data } = useRelicOcrPrefs();
  const setPrefs = useSetRelicOcrPrefs();
  const prefs = data ?? RELIC_OCR_DEFAULTS;
  const [testing, setTesting] = useState(false);
  const save = (patch: Partial<RelicOcrPrefs>) =>
    setPrefs.mutate({ ...prefs, ...patch }, { onError: (e) => pushToast(errorMessage(e)) });
  const testCapture = async () => {
    setTesting(true);
    try {
      const cap = await triggerRelicCrack();
      if (cap.error) pushToast(cap.error);
      else pushToast(`Read ${cap.rewards.length} rewards in ${cap.ocr_ms} ms`, "info");
    } catch (e) {
      pushToast(errorMessage(e));
    } finally {
      setTesting(false);
    }
  };

  return (
    <Section title="Relic reward prices">
      <Row
        label="Read the reward screen with a shortcut"
        hint="Takes one screenshot, reads the part names on your computer and shows their prices, the way WFInfo does. No game files or memory are touched."
      >
        <Switch
          label="Relic reward prices"
          on={prefs.enabled}
          onChange={(on) => save({ enabled: on })}
        />
      </Row>
      <Row
        label="Shortcut"
        hint="Click, then press the keys. It can't be the Void Cascade shortcut."
        off={!prefs.enabled}
      >
        <KeybindCapture value={prefs.hotkey} onChange={(hotkey) => save({ hotkey })} />
      </Row>
      <Row
        label="Stays on screen for"
        hint="You have about 10 seconds to choose a reward."
        off={!prefs.enabled}
      >
        <NumberField
          label="Seconds on screen"
          value={prefs.duration_secs}
          unit="seconds"
          min={3}
          max={30}
          onSave={(n) => save({ duration_secs: n })}
        />
      </Row>
      <Row
        label="Try it"
        hint="Show the price box with sample prices, or read whatever is on screen now."
      >
        <button
          type="button"
          className="btn"
          onClick={() => testRelicOverlay().catch((e) => pushToast(errorMessage(e)))}
        >
          Show sample
        </button>
        <button
          type="button"
          className="btn"
          disabled={!prefs.enabled || testing}
          onClick={testCapture}
        >
          {testing ? "Reading…" : "Read now"}
        </button>
      </Row>
      {IS_LINUX ? (
        <p className="set-note">
          Run Warframe in <b>Borderless or Windowed Fullscreen</b>. This works in a Wayland session
          too.
        </p>
      ) : null}
    </Section>
  );
}

// Dev-only factory reset, behind a two-step confirm (the spec wants warning screens).
function DangerZone() {
  const [armed, setArmed] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [wiping, setWiping] = useState(false);
  const doWipe = async () => {
    setWiping(true);
    try {
      await wipeApp(); // erases everything + restarts the app; this call won't resolve
    } catch {
      setWiping(false);
    }
  };
  if (!armed) {
    return (
      <Row
        label="Erase everything"
        hint="Inventory, sales, watchlist, settings and prices, then a restart as a fresh install. This can't be undone."
      >
        <button type="button" className="btn warn" onClick={() => setArmed(true)}>
          Erase…
        </button>
      </Row>
    );
  }
  return (
    <div className="wipe-confirm">
      <div className="wipe-warn">
        This erases <b>everything</b>: your inventory, sales, watchlist, buy list, settings and all
        prices. WFIT then restarts empty. There is no undo.
      </div>
      <div className="wipe-act">
        <input
          type="text"
          placeholder="Type ERASE to confirm"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          spellCheck={false}
          autoComplete="off"
        />
        <button
          type="button"
          className="btn warn"
          disabled={confirm !== "ERASE" || wiping}
          onClick={doWipe}
        >
          {wiping ? "Erasing…" : "Erase everything"}
        </button>
        <button
          type="button"
          className="btn"
          disabled={wiping}
          onClick={() => {
            setArmed(false);
            setConfirm("");
          }}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// Developer aid: fill the DB with a random owned inventory + account so the
// value-bearing screens can be exercised without a live game-client scan.
// Both actions back up / are reversible, but still confirm before replacing data.
function SimPanel() {
  const sim = useSimulateInventory();
  const clear = useClearSimulatedInventory();
  const [armed, setArmed] = useState<null | "sim" | "clear">(null);
  // How full the simulated account is: % of the tradeable catalog it owns.
  // High = a lived-in, near-maxed account (thousands of items).
  const [fill, setFill] = useState(75);
  const busy = sim.isPending || clear.isPending;
  return (
    <>
      <Row label="Inventory size" hint="How much of the catalog the made-up account owns.">
        <div className="sim-scale">
          <input
            type="range"
            min={5}
            max={100}
            step={5}
            value={fill}
            disabled={busy}
            onChange={(e) => setFill(Number(e.target.value))}
            aria-label="Inventory fill percent"
          />
          <span className="num">{fill}%</span>
        </div>
      </Row>
      <Row
        label="Fill with made-up data"
        hint="Replaces your inventory and account to test the screens. Makes a backup first."
      >
        {armed === "sim" ? (
          <div className="wipe-act">
            <button
              type="button"
              className="btn warn"
              disabled={busy}
              onClick={() => {
                sim.mutate(fill);
                setArmed(null);
              }}
            >
              {sim.isPending ? "Filling…" : "Replace my data"}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => setArmed(null)}>
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="btn warn"
            disabled={busy}
            onClick={() => setArmed("sim")}
          >
            Fill…
          </button>
        )}
      </Row>
      <Row label="Clear made-up data" hint="Empties the inventory and account again.">
        {armed === "clear" ? (
          <div className="wipe-act">
            <button
              type="button"
              className="btn warn"
              disabled={busy}
              onClick={() => {
                clear.mutate();
                setArmed(null);
              }}
            >
              {clear.isPending ? "Clearing…" : "Clear everything"}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => setArmed(null)}>
              Cancel
            </button>
          </div>
        ) : (
          <button type="button" className="btn" disabled={busy} onClick={() => setArmed("clear")}>
            Clear…
          </button>
        )}
      </Row>
    </>
  );
}

// Opens the local dev web dashboard (stress + observability + fault injection).
// The URL is only non-null when the app was launched with the dev-dashboard build
// (`npm run tauri:dev:dash`); otherwise the button explains how to enable it.
function DevDashboardRow() {
  const { data: url } = useDevDashboardUrl();
  const open = useOpenDevDashboard();
  return (
    <Row
      label="Web dashboard"
      hint={
        url
          ? `Metrics, load and fault tests at ${url}`
          : "Not running. Start WFIT with npm run tauri:dev:dash."
      }
    >
      <button
        type="button"
        className="btn"
        disabled={!url || open.isPending}
        onClick={() => open.mutate()}
      >
        {url ? "Open dashboard" : "Unavailable"}
      </button>
    </Row>
  );
}

export function Settings({
  onNavigate,
  focusSection,
}: {
  onNavigate: (id: ScreenId) => void;
  /** Section to scroll to + flash on mount ("updates" from the update notification). */
  focusSection?: string | null;
}) {
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs());
  // Notification deep-link: scroll the About panel into view and flash the
  // Updates row, so "new version" clicks land on the control that installs it.
  const aboutRef = useRef<HTMLElement | null>(null);
  const [flashUpdates, setFlashUpdates] = useState(false);
  useEffect(() => {
    if (focusSection !== "updates") return;
    aboutRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    setFlashUpdates(true);
    const t = setTimeout(() => setFlashUpdates(false), 1700);
    return () => clearTimeout(t);
  }, [focusSection]);
  const { data: summary } = useSummary();
  const { data: account } = useWfmAccount();
  const { data: version } = useAppVersion();
  const { data: backups = [] } = useBackups();
  const backup = useBackupNow();
  const prices = usePricesRefresh();
  const catalog = useCatalogRefresh();
  const sets = useSetsRefresh();
  const rebuild = useRebuildCache();
  const updateAll = useUpdateGameData();
  const [updProg, setUpdProg] = useState<GameDataProgress | null>(null);
  // Mirror the backend's game-data-progress events into a live bar; clear when idle.
  useEffect(() => {
    const un = listen<GameDataProgress>("game-data-progress", (e) => setUpdProg(e.payload));
    return () => {
      un.then((f) => f());
    };
  }, []);
  useEffect(() => {
    if (!updateAll.isPending) setUpdProg(null);
  }, [updateAll.isPending]);
  const { data: excluded = [] } = useExcludedRarities();
  const setExcluded = useSetExcludedRarities();
  const { data: excludedMinPlat = 0 } = useExcludedMinPlat();
  const setExcludedMin = useSetExcludedMinPlat();
  const { data: catFloors = {} } = useExcludedMinPlatByCat();
  const setCatFloors = useSetExcludedMinPlatByCat();
  const saveCatFloor = (cat: string, n: number) => {
    const { [cat]: _old, ...rest } = catFloors;
    setCatFloors.mutate(n > 0 ? { ...rest, [cat]: n } : rest);
  };
  const { data: recMinPrice = 15 } = useRecMinPrice();
  const setRecMin = useSetRecMinPrice();
  const [dev, setDevState] = useState(() => {
    try {
      return localStorage.getItem("wfit-dev") === "1";
    } catch {
      return false;
    }
  });
  const setDev = (v: boolean) => {
    setDevState(v);
    try {
      localStorage.setItem("wfit-dev", v ? "1" : "0");
    } catch {
      /* ignore */
    }
  };

  const toggleRarity = (r: string) =>
    setExcluded.mutate(excluded.includes(r) ? excluded.filter((x) => x !== r) : [...excluded, r]);
  const hasWallpaper = useHasWallpaper();
  const update = (patch: Partial<Prefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    savePrefs(next);
  };

  const busy =
    prices.isPending ||
    catalog.isPending ||
    sets.isPending ||
    rebuild.isPending ||
    updateAll.isPending;
  const upd = updateAll.data;

  return (
    <div className="settings">
      <Section title="Appearance">
        <Row label="Theme">
          <Seg
            value={prefs.theme === "wallpaper" && !hasWallpaper ? "dark" : prefs.theme}
            options={[
              ["dark", "Dark"],
              ["light", "Light"],
              ...(hasWallpaper ? [["wallpaper", "Wallpaper"] as [string, string]] : []),
            ]}
            onChange={(v) => update({ theme: v as Theme })}
          />
        </Row>
        <Row label="Font" hint={FONTS.find((f) => f.value === prefs.font)?.hint}>
          <Seg
            value={prefs.font}
            options={FONTS.map((f) => [f.value, f.label] as [string, string])}
            onChange={(v) => update({ font: v as Font })}
          />
        </Row>
        <Row label="Row height">
          <Seg
            value={prefs.dense ? "dense" : "comfy"}
            options={[
              ["comfy", "Normal"],
              ["dense", "Small"],
            ]}
            onChange={(v) => update({ dense: v === "dense" })}
          />
        </Row>
        <Row label="Colored price changes" hint="Green when a price rises, red when it falls.">
          <Switch
            label="Colored price changes"
            on={!prefs.flatDeltas}
            onChange={(on) => update({ flatDeltas: !on })}
          />
        </Row>
        <Row
          label="Time zone"
          hint={`For clock times on Rotation. Automatic follows your computer (${systemTimezone()}).`}
        >
          <select value={prefs.timezone} onChange={(e) => update({ timezone: e.target.value })}>
            <option value="auto">Automatic</option>
            {timezoneOptions().map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </Row>
      </Section>

      <Notifications />

      <Overlay />

      <RelicOcr />

      <Section title="Portfolio value">
        <Row
          label="Leave out mods"
          hint="Mods of the picked rarities stop counting. They stay in your inventory, dimmed."
        >
          <div className="seg">
            {RARITIES.map(([v, l]) => (
              <button
                key={v}
                type="button"
                className="chip"
                aria-pressed={excluded.includes(v)}
                onClick={() => toggleRarity(v)}
              >
                {l}
              </button>
            ))}
          </div>
        </Row>
        {excluded.length > 0 ? (
          <Row label="Except mods worth at least" hint="With 0, none of them count.">
            <NumberField
              label="Least platinum"
              value={excludedMinPlat}
              unit="p"
              onSave={(n) => setExcludedMin.mutate(n)}
            />
          </Row>
        ) : null}
        <Row
          label="Leave out cheap items"
          hint="Items at this price or less stop counting. With 0, all of them count."
        >
          <div className="cat-mins">
            {CAT_FLOORS.map(([k, l]) => (
              <div key={k}>
                {l}
                <NumberField
                  label={`${l}, platinum`}
                  value={catFloors[k] ?? 0}
                  unit="p"
                  onSave={(n) => saveCatFloor(k, n)}
                />
              </div>
            ))}
          </div>
        </Row>
      </Section>

      <Section title="Listings">
        <Row label="Recommend items worth at least" hint="Cheaper ones aren't worth the trade.">
          <NumberField
            label="Least platinum"
            value={recMinPrice}
            unit="p"
            onSave={(n) => setRecMin.mutate(n)}
          />
        </Row>
        <Row label="warframe.market account">
          <span className="muted">
            {account?.connected
              ? `${account.username}${account.has_session ? ", signed in" : ""}`
              : "Not connected"}
          </span>
          <button type="button" className="btn" onClick={() => onNavigate("listings")}>
            Manage
          </button>
        </Row>
      </Section>

      <Section
        title="Game data"
        about={summary?.last_synced ? `Updated ${ago(summary.last_synced)}` : undefined}
      >
        <Row
          label="Update game data"
          hint="After a Warframe patch: new items, relics, sets and vault changes. Takes about a minute."
        >
          <button type="button" className="btn" disabled={busy} onClick={() => updateAll.mutate()}>
            {updateAll.isPending ? "Updating…" : "Update"}
          </button>
        </Row>
        {updateAll.isPending ? (
          <div className="upd-status">
            <div className="upd-prog">
              <div
                className={clsx("upd-prog-fill", (updProg?.total ?? 0) === 0 && "indeterminate")}
                style={
                  updProg && updProg.total > 0
                    ? { width: `${Math.round((updProg.current / updProg.total) * 100)}%` }
                    : undefined
                }
              />
            </div>
            {updProg
              ? `Step ${updProg.step} of ${updProg.steps}, ${updProg.label}${
                  updProg.total > 0 ? ` ${updProg.current} of ${updProg.total}` : ""
                }`
              : "Starting…"}
          </div>
        ) : null}
        {upd && !updateAll.isPending ? (
          <div className="upd-status">
            {`Done: ${upd.catalog_new} new items, ${upd.relics_new} new relics, ${
              upd.vault_refreshed ? "vault updated" : "vault unchanged"
            }, ${upd.sets_synced} set parts checked.`}
          </div>
        ) : null}
        <Row label="Refresh prices">
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => prices.mutate({ force: true })}
          >
            {prices.isPending ? "Refreshing…" : "Refresh"}
          </button>
        </Row>
        <Row label="Refresh item list">
          <button type="button" className="btn" disabled={busy} onClick={() => catalog.mutate()}>
            {catalog.isPending ? "Refreshing…" : "Refresh"}
          </button>
        </Row>
        <Row label="Refresh set parts" hint="Slower, because it asks for one set at a time.">
          <button type="button" className="btn" disabled={busy} onClick={() => sets.mutate()}>
            {sets.isPending ? "Refreshing…" : "Refresh"}
          </button>
        </Row>
        <Row
          label="Start over with prices"
          hint="Deletes prices, price history and set data and fetches them again. Your inventory, sales and watchlist stay."
        >
          <button
            type="button"
            className="btn warn"
            disabled={busy}
            onClick={() => rebuild.mutate()}
          >
            {rebuild.isPending ? "Working…" : "Start over"}
          </button>
        </Row>
      </Section>

      <Section title="Backups">
        <Row
          label="Back up now"
          hint="The newest 10 are kept. WFIT also makes one before every database update."
        >
          <button type="button" className="btn text" onClick={() => openBackupsDir()}>
            Open folder
          </button>
          <button
            type="button"
            className="btn"
            disabled={backup.isPending}
            onClick={() => backup.mutate()}
          >
            {backup.isPending ? "Backing up…" : "Back up"}
          </button>
        </Row>
        {backups.map((b) => (
          <div key={b.file_name} className="backup-row num">
            <span title={b.file_name}>{new Date(b.modified_at).toLocaleString()}</span>
            {fmtBytes(b.size_bytes)}
          </div>
        ))}
      </Section>

      <GameScanPanel />

      <Section title="About" at={aboutRef}>
        <Row label="Version">
          <span className="num">{version ?? "…"}</span>
        </Row>
        <UpdatesRow flash={flashUpdates} />
        <Row label="Prices and world info from">
          <span className="muted">warframe.market, warframestat.us and DE</span>
        </Row>
        <Row label="Database">
          <span className="muted">$APPDATA/dev.finn.wfit/wfit.sqlite</span>
        </Row>
        <Row label="Developer mode" hint="Shows testing tools, one of which erases everything.">
          <Switch label="Developer mode" on={dev} onChange={setDev} />
        </Row>
      </Section>

      {dev ? (
        <Section title="Developer">
          <DevDashboardRow />
          <SimPanel />
          <DangerZone />
        </Section>
      ) : null}
    </div>
  );
}
