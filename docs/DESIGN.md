# WFIT's look

Dark, dense and crisp: tables with column lines, numbers that line up, strong contrast. Around the
tables it is quiet: plain words, few controls, and color only where it means something. All styles
live in `src/theme.css`; use its tokens and never write a color into a component.

## Text

- The font is the system's own (`--system`), 13px, with bold headings. Settings offers Inter, Lexend
  and Atkinson instead (`body[data-font]`). Numbers use the same font with `tabular-nums`, so columns
  line up. Lexend borrows Inter's digits because its own differ in width.
- Sentence case everywhere. No all-caps labels and no letter-spacing.
- Plain words over shorthand: "7 days", "3 owned", "2 of 5", "Prices from 17 days ago". No chains of
  words joined by dots.
- Explain a setting in one visible line under its label, not behind an info icon.

## Boxes

- No borders or boxes around words. A tag (`.itag`) is a plain word beside the name, grey unless its
  color means something. The same goes for tiers, grades, verdicts and currencies.
- Lines separate things: `--line` between rows and columns, running edge to edge and meeting other
  lines. No shadows except under things that float (menus, dialogs, dragged tiles).
- No gradients, no banners, no see-through surfaces.
- Corners: `--r` (6px) for controls, `--r-lg` (10px) for dialogs and Home's tiles. Tables are square.

## Color

| Token | Meaning |
|---|---|
| `--ink` `--soft` `--faint` | text: main, secondary, least important |
| `--accent` | the one main button, switches, checked boxes |
| `--fill` `--fill-on` | background of a field or button, and of a pressed one |
| `--pos` `--neg` `--hot` | good or up, bad or down, needs attention |
| `--plat` `--ducat` `--aya` `--regal` `--essence` `--cred` `--standing` | one color per currency |
| `--t-lith` … `--t-omnia` | relic tiers |
| `--t-exotic` `--t-legend` `--t-rare` | what an inventory item is worth |
| `--c-*` | world cycles |
| `--g-s` … `--g-f` | arbitration grades |

Text colors keep a contrast of at least 4.5:1 in every theme.

**Themes.** Dark is the default, `body.light` replaces the palette, and Wallpaper takes its grounds,
text and accent from the desktop. `src/lib/wallpaperTheme.ts` turns the wallpaper's colors into the
tokens above, moves them only as far as readability needs, and keeps every color that has a meaning.

Wallpaper shows up in Settings when `$XDG_CONFIG_HOME/wfit/wallpaper.json` (usually
`~/.config/wfit/wallpaper.json`) can be read, on Linux only. Any theming tool can write it, and the
app follows changes while it runs:

```json
{
  "version": 1,
  "dark": {
    "surface": "#0e1420",
    "surface_container": "#1a2130",
    "surface_container_high": "#242c3d",
    "on_surface": "#dde2f0",
    "on_surface_variant": "#c0c7d8",
    "outline": "#8a91a2",
    "primary": "#a9c7ff"
  }
}
```

A `light` palette with the same roles is optional.

## The window

- **Sidebar** (`Sidebar.tsx`): solid, attached to the window, groups that fold. It slides away
  completely. "Add items" is a plain first row.
- **Top row**: the screen's name, one search field, sync, refresh, notifications, window buttons.
  The search belongs to the screen it is on (`lib/searchSchemas.ts`).
  It sits in the middle of the window and stays there when the sidebar or a panel opens. Where
  there is no room, the price age goes first, then the search moves left, then it gets shorter.
- **Right-hand panels** (`SidePanel.tsx`): attached to the window like the sidebar, with the same
  motion (`--slide`, `--ease`). The page makes room, and on a narrow window the panel covers it.
  Item, set, relic and arcane details all use it.

## Building blocks

| Block | Use |
|---|---|
| `.tools` | the one row of controls: `Chip`, `Dropdown`, `FilterMenu`, `.btn.text`; `.sp` pushes the rest to the right |
| `.statband` with `StatBox` | a ruled strip of key numbers, always one line |
| `.tpanel` with `.tpanel-h` | a section heading and what belongs to it, no frame |
| `.dtable` | every table; `SortTh` for sortable headings, `TableStatus` for loading, error and empty |
| `.dtable.cols` | tables on one screen whose columns should line up (fixed widths) |
| `.rtable` | a table that owns the page's scroll, with a sticky heading and total (Relics, Sets) |
| `.dgrid` with `Fact` | pairs of facts in a panel or dialog |
| `Section`, `Row`, `Switch`, `Seg`, `NumberField` (`settings.tsx`) | settings |
| `Icon` | 24-unit strokes in the text's color, never in a box |
| `Glyph` | an item's picture, without a frame; empty when there is none |

A screen has at most one filled button (`.btn.pri`). Everything else is `.btn` or `.btn.text`, and
actions in a table row are text.

Page variants, chosen in `App.tsx`: list screens run edge to edge, `content-flush` gives the table
its own scroll (Relics, Sets, Vendors), and `content-pad` adds margins (Home, Settings).

## Motion

Short and only where something moves: the sidebar, panels, folding groups, menus. It is all off when
the system asks for reduced motion. Countdowns turn orange below 5 minutes and red below 90 seconds.

## Before you call a screen done

1. Dark, light and Wallpaper, at 1000px and at full width.
2. Every line reaches another line or the edge of the window.
3. `/` focuses the search and the screen's own search terms filter the rows.
4. Clicking an item opens its panel, and Escape closes it.

The in-game overlays (`src/overlay`, `src/relic_overlay`) have their own styles: they follow
Warframe's HUD, not this page.
