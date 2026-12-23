// Turns the wallpaper's colors into WFIT's design tokens (the Wallpaper theme). Grounds, text and
// accent come from the wallpaper; colors that mean something (profit, tiers, currencies) stay
// WFIT's own. Everything is nudged just enough to stay readable, whatever the wallpaper.

export interface Palette {
  surface: string;
  surface_container: string;
  surface_container_high: string;
  on_surface: string;
  on_surface_variant: string;
  outline: string;
  primary: string;
}
export interface WallpaperColors {
  dark: Palette;
  light: Palette;
}

type Rgb = [number, number, number];
const BLACK = "#000000";
const WHITE = "#ffffff";

const rgb = (hex: string): Rgb =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as Rgb;

/** `share` of `b` in `a`, 0 to 1. Mixing in black or white keeps the hue. */
function mix(a: string, b: string, share: number): string {
  const to = rgb(b);
  const out = rgb(a).map((v, i) => Math.round(v + (to[i] - v) * share));
  return `#${out.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** `color`, mixed with `toward` in small steps until `ok`. */
function nudge(color: string, toward: string, ok: (c: string) => boolean): string {
  for (let share = 0; share < 1; share += 0.02) {
    const c = mix(color, toward, share);
    if (ok(c)) return c;
  }
  return toward;
}

/** The theme for these colors. `preferLight` picks the scheme when the file holds two; when both
 *  are the same, the tool already followed the desktop and the colors themselves say which it is.
 *  `meaning` holds the tokens whose color carries a meaning, as the base theme has them. */
export function themeFrom(
  colors: WallpaperColors,
  preferLight: boolean,
  meaning: (light: boolean) => Record<string, string>,
): { light: boolean; tokens: Record<string, string> } {
  const p = preferLight ? colors.light : colors.dark;
  const light = luminance(p.surface) > luminance(p.on_surface);
  const [text, back] = light ? [BLACK, WHITE] : [WHITE, BLACK];

  // A mid-tone surface leaves no room for readable text, so it moves away from the text's side.
  const ground = (c: string) => nudge(c, back, (g) => contrast(g, text) >= 8.5);
  const bg = ground(p.surface);
  // Raised surfaces must differ from the page even where the wallpaper's don't.
  const raised = (c: string, least: number) =>
    nudge(ground(c), light ? BLACK : WHITE, (g) => contrast(g, bg) >= least);
  const panel = raised(p.surface_container, 1.05);
  const hover = raised(p.surface_container_high, 1.12);
  const grounds = [bg, panel, hover];
  const readable = (c: string, least: number) =>
    nudge(c, text, (t) => grounds.every((g) => contrast(t, g) >= least));

  const ink = readable(p.on_surface, 7);
  const accent = readable(p.primary, 4.5);
  const tokens: Record<string, string> = {
    "--bg": bg,
    "--bg-2": mix(bg, panel, 0.5),
    "--panel": panel,
    "--panel-2": mix(panel, hover, 0.5),
    "--hover": hover,
    "--line": mix(panel, ink, 0.12),
    "--line-2": mix(panel, ink, 0.22),
    "--ink": ink,
    "--soft": readable(p.on_surface_variant, 5.5),
    "--faint": readable(p.outline, 4.5),
    "--accent": accent,
    "--accent-ink": bg,
  };
  for (const [name, color] of Object.entries(meaning(light))) tokens[name] = readable(color, 4.5);
  return { light, tokens };
}
