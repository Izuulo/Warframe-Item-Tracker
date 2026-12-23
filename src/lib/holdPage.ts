// The sidebar and the right-hand panels slide by changing width, and the page sits
// between them. Left alone, a big table would lay itself out again on every frame of
// the slide. Instead the page takes its final width once, at the start, and only the
// panels move.

/** As long as the slides take (--slide in theme.css), plus a frame or two. */
const SLIDE_MS = 360;
let timer = 0;

const pageEl = () => document.querySelector<HTMLElement>(".main > .content");

/** Call as `panel` starts sliding to a width of `to` pixels. */
export function holdPage(panel: HTMLElement | null, to: number) {
  const page = pageEl();
  // Over a narrow window the panels lie on top and the page doesn't change width.
  if (!panel || !page || getComputedStyle(panel).position === "absolute") return;
  const now = page.parentElement?.clientWidth ?? 0;
  page.style.width = `${now + panel.getBoundingClientRect().width - to}px`;
  window.clearTimeout(timer);
  timer = window.setTimeout(letPageGo, SLIDE_MS);
}

/** Keeps the page as wide as it is until `letPageGo`, for a drag of unknown length. */
export function freezePage() {
  const page = pageEl();
  window.clearTimeout(timer);
  if (page) page.style.width = `${page.clientWidth}px`;
}

export function letPageGo() {
  const page = pageEl();
  if (page) page.style.width = "";
}
