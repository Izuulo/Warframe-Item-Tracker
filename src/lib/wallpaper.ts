// The wallpaper's colors: loaded from the backend, which reads the file a theming tool writes
// (src-tauri/src/wallpaper_colors.rs), and followed while the app runs. Nothing arrives where no
// tool writes that file, and then the Wallpaper theme isn't offered.
import { listen } from "@tauri-apps/api/event";
import { useSyncExternalStore } from "react";
import { getWallpaperColors } from "./api";
import { type WallpaperColors, themeFrom } from "./wallpaperTheme";

/** Tokens whose color means something. The theme keeps them, only adjusted to stay readable. */
const MEANING = [
  "pos neg hot blue",
  "t-exotic t-legend t-rare t-basic t-lith t-meso t-neo t-axi t-req t-omnia",
  "c-day c-night c-warm c-cold c-fass c-vome c-joy c-anger c-envy c-sorrow c-fear",
  "ducat plat aya regal essence cred standing",
  "g-s g-a g-b g-c g-d g-f",
]
  .join(" ")
  .split(" ")
  .map((name) => `--${name}`);

// Kept for the next launch, so the first paint already has the colors.
const KEY = "wfit.wallpaper";
let colors: WallpaperColors | null = null;
try {
  colors = JSON.parse(localStorage.getItem(KEY) ?? "null");
} catch {
  // no cache: the backend answers in a moment
}
const listeners = new Set<() => void>();

function setColors(next: WallpaperColors | null): void {
  colors = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // only the next launch's first paint misses it
  }
  for (const tell of listeners) tell();
}

/** Loads the colors and calls `onChange` for them and for every later wallpaper. */
export function followWallpaper(onChange: () => void): void {
  listeners.add(onChange);
  listen<WallpaperColors | null>("wallpaper-colors", (e) => setColors(e.payload)).catch(() => {});
  getWallpaperColors()
    .then(setColors)
    .catch(() => {});
}

/** Whether there are wallpaper colors to use. */
export const useHasWallpaper = (): boolean =>
  useSyncExternalStore(
    (tell) => {
      listeners.add(tell);
      return () => listeners.delete(tell);
    },
    () => colors !== null,
  );

/** Paints the page with the wallpaper's colors, or takes them off again. False when there are
 *  none, so the caller falls back to a theme of its own. */
export function paintWallpaper(on: boolean): boolean {
  const { style, classList } = document.body;
  for (const name of [...style].filter((n) => n.startsWith("--"))) style.removeProperty(name);
  if (!on || !colors) return false;
  const base = (light: boolean) => {
    classList.toggle("light", light);
    const css = getComputedStyle(document.body);
    return Object.fromEntries(MEANING.map((name) => [name, css.getPropertyValue(name).trim()]));
  };
  const preferLight = matchMedia("(prefers-color-scheme: light)").matches;
  const { tokens } = themeFrom(colors, preferLight, base);
  for (const [name, color] of Object.entries(tokens)) style.setProperty(name, color);
  return true;
}
