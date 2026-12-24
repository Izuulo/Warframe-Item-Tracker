// The right-hand panel (item, set, relic, arcane collection): the sidebar's twin.
// It is a solid column docked to the window's right edge, and the page makes room
// beside it, so the table it was opened from stays readable and clickable. Over a
// narrow window it covers the page instead (theme.css).
//
// Panels stack: an item opened from a relic lies on top of it, and closing the item
// uncovers the relic again. Each one renders into the frame's `.dock`, which takes
// the width of whichever is on top.
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { freezePage, holdPage, letPageGo } from "../lib/holdPage";
import { Icon } from "./Icon";

/** Open panels, oldest first. The last one is on top. */
const stack: HTMLElement[] = [];

/** The dock's move, for the parts CSS can't do. Matches --slide and --ease. */
const MOVE = { duration: 320, easing: "cubic-bezier(0.16, 1, 0.3, 1)" };
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function fit(dock: HTMLElement) {
  const top = stack[stack.length - 1];
  const width = top?.style.getPropertyValue("--w") ?? "0px";
  if (!dock.hasAttribute("data-sizing")) {
    holdPage(dock, Math.min(Number.parseFloat(width), window.innerWidth - 80));
  }
  dock.style.setProperty("--dock", width);
  dock.parentElement?.toggleAttribute("data-docked", top != null);
}

/** React removes a closed panel at once, so a copy stays behind to slide out. */
function leave(sheet: HTMLElement, dock: HTMLElement) {
  if (still()) return;
  const ghost = sheet.cloneNode(true) as HTMLElement;
  for (const el of ghost.querySelectorAll(".modal-scrim")) el.remove();
  ghost.dataset.leaving = "";
  ghost.inert = true;
  dock.append(ghost);
  const body = ghost.querySelector(".panel-body");
  if (body) body.scrollTop = sheet.querySelector(".panel-body")?.scrollTop ?? 0;
  // With nothing underneath, the dock itself closes and takes the copy with it.
  if (stack.length > 0) ghost.animate({ transform: ["none", "translateX(100%)"] }, MOVE);
  window.setTimeout(() => ghost.remove(), MOVE.duration);
}

function savedWidth(key: string, min: number, start: number): number {
  const saved = Number(localStorage.getItem(key));
  return Number.isFinite(saved) && saved >= min ? saved : start;
}

export function SidePanel({
  id,
  widthKey,
  min,
  start,
  title,
  sub,
  onClose,
  children,
}: {
  /** What the panel shows; a new one starts at the top again. */
  id: string;
  /** localStorage key its dragged width is remembered under. */
  widthKey: string;
  /** Narrowest it can be dragged, and its width the first time. */
  min: number;
  start: number;
  title: ReactNode;
  sub?: ReactNode;
  onClose: () => void;
  children?: ReactNode;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(() => savedWidth(widthKey, min, start));

  useLayoutEffect(() => {
    const el = sheet.current;
    const dock = el?.parentElement;
    if (!el || !dock) return;
    for (const ghost of dock.querySelectorAll("[data-leaving]")) ghost.remove();
    if (stack.length > 0 && !still()) {
      el.animate({ transform: ["translateX(100%)", "none"] }, MOVE);
    }
    stack.push(el);
    return () => {
      stack.splice(stack.indexOf(el), 1);
      leave(el, dock);
      fit(dock);
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the width is read from the element's style
  useLayoutEffect(() => {
    const dock = sheet.current?.parentElement;
    if (dock) fit(dock);
  }, [width]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the panel shows something else
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [id]);

  // Escape closes the top panel, but not while it belongs to a dialog or to a field
  // on the page. It listens in the capture phase so it decides before a dialog's own
  // handler has closed that dialog.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = sheet.current;
      if (e.key !== "Escape" || !el || stack[stack.length - 1] !== el) return;
      if (document.body.classList.contains("modal-open")) return;
      const field = (e.target as Element | null)?.closest?.("input, textarea, select");
      if (field && !el.contains(field)) return;
      // The panel underneath listens too, and must not take the same key press.
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const dock = sheet.current?.parentElement;
    let w = width;
    const onMove = (ev: PointerEvent) => {
      w = Math.min(Math.max(window.innerWidth - ev.clientX, min), window.innerWidth - 80);
      setWidth(w);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.style.userSelect = "";
      dock?.removeAttribute("data-sizing");
      letPageGo();
      try {
        localStorage.setItem(widthKey, String(Math.round(w)));
      } catch {
        // ignore persistence failures
      }
    };
    document.body.style.userSelect = "none";
    dock?.setAttribute("data-sizing", "");
    freezePage();
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const dock = document.querySelector(".dock");
  if (!dock) return null;
  return createPortal(
    <>
      {/* Only there when the panel covers the page: a click beside it closes it. */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Escape is the keyboard equivalent */}
      <div className="dock-away" onClick={onClose} />
      <div className="panel" ref={sheet} style={{ "--w": `${width}px` } as React.CSSProperties}>
        <div className="panel-grip" onPointerDown={startResize} title="Drag to resize" />
        <div className="panel-h" data-tauri-drag-region>
          <button type="button" className="icon-btn" title="Close (Esc)" onClick={onClose}>
            <Icon name="close" />
          </button>
          <div className="panel-t" data-tauri-drag-region>
            {title}
          </div>
        </div>
        <div className="panel-body" ref={body}>
          {sub != null ? <div className="panel-sub">{sub}</div> : null}
          {children}
        </div>
      </div>
    </>,
    dock,
  );
}
