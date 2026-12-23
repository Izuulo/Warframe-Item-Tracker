import { clsx } from "../lib/format";
import { usePersistedJSON } from "../lib/persist";
import { Icon, type IconName } from "./Icon";

export type ScreenId =
  | "home"
  | "inventory"
  | "sets"
  | "trends"
  | "watchlist"
  | "buy"
  | "market"
  | "rivens"
  | "listings"
  | "ducats"
  | "arcanes"
  | "relics"
  | "rotation"
  | "vendors"
  | "account"
  | "sold"
  | "settings";

interface NavDef {
  /** Also the name of its icon. */
  id: ScreenId & IconName;
  label: string;
}

const HOME: NavDef = { id: "home", label: "Home" };

// Grouped by workflow so the screens read as a small set of intents rather than a
// flat list. Each group folds.
const GROUPS: { label: string; items: NavDef[] }[] = [
  {
    label: "Portfolio",
    items: [
      { id: "inventory", label: "Inventory" },
      { id: "sets", label: "Sets" },
      { id: "arcanes", label: "Arcanes" },
      { id: "relics", label: "Relics" },
      { id: "ducats", label: "Ducats" },
    ],
  },
  {
    label: "Trading",
    items: [
      { id: "listings", label: "Listings" },
      { id: "sold", label: "Sold history" },
      { id: "market", label: "Market" },
      { id: "rivens", label: "Rivens" },
    ],
  },
  {
    label: "Planning",
    items: [
      { id: "watchlist", label: "Watchlist" },
      { id: "buy", label: "Buy list" },
      { id: "trends", label: "Trends" },
    ],
  },
  {
    label: "World",
    items: [
      { id: "rotation", label: "Rotation" },
      { id: "vendors", label: "Vendors" },
    ],
  },
];

const FOOT: NavDef[] = [
  { id: "account", label: "Account" },
  { id: "settings", label: "Settings" },
];

/** Every screen's name, for the top row. */
export const TITLES = Object.fromEntries(
  [HOME, ...GROUPS.flatMap((g) => g.items), ...FOOT].map((n) => [n.id, n.label]),
) as Record<ScreenId, string>;

export function Sidebar({
  screen,
  hidden,
  onNavigate,
  onAdd,
  badges,
}: {
  screen: ScreenId;
  hidden: boolean;
  onNavigate: (id: ScreenId) => void;
  onAdd: () => void;
  badges: Partial<Record<ScreenId, string>>;
}) {
  const [shut, setShut] = usePersistedJSON<string[]>("wfit.navClosed", []);
  const toggle = (label: string) =>
    setShut((s) => (s.includes(label) ? s.filter((x) => x !== label) : [...s, label]));

  const row = (n: NavDef) => (
    <button
      type="button"
      className="nav-item"
      data-screen={n.id}
      aria-current={screen === n.id}
      onClick={() => onNavigate(n.id)}
    >
      <Icon name={n.id} />
      {n.label}
      {badges[n.id] ? <span className="ct">{badges[n.id]}</span> : null}
    </button>
  );

  return (
    <aside className="sidebar" aria-hidden={hidden}>
      {/* Keeps its width while the sidebar opens and shuts, so it slides rather than squeezes. */}
      <div className="sidebar-inner">
        {/* Room for the show/hide button (App), and somewhere to drag the window by. */}
        <div className="nav-top" data-tauri-drag-region />
        <button type="button" className="nav-item" onClick={onAdd}>
          <Icon name="plus" />
          Add items
        </button>
        {row(HOME)}

        <nav className="nav-list" aria-label="Screens">
          {GROUPS.map((g) => {
            const closed = shut.includes(g.label);
            return (
              <div className={clsx("nav-group", closed && "shut")} key={g.label}>
                <button
                  type="button"
                  className="nav-group-h"
                  aria-expanded={!closed}
                  onClick={() => toggle(g.label)}
                >
                  {g.label}
                  <Icon name="chevron-down" />
                </button>
                {/* A folded group still shows the screen you're on. */}
                {g.items.map((n) => (
                  <div className={clsx("nav-fold", n.id === screen && "here")} key={n.id}>
                    <div>{row(n)}</div>
                  </div>
                ))}
              </div>
            );
          })}
        </nav>

        <div className="nav-foot">
          {FOOT.map((n) => (
            <div key={n.id}>{row(n)}</div>
          ))}
        </div>
      </div>
    </aside>
  );
}
