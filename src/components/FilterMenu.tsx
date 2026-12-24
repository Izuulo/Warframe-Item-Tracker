// The less-used filters of a screen, behind one quiet button that says how many are on.
import { type ReactNode, useEffect, useRef, useState } from "react";
import { clsx } from "../lib/format";
import { Icon } from "./Icon";

export function FilterMenu({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", away);
    return () => window.removeEventListener("mousedown", away);
  }, [open]);

  return (
    <div className="viewsel" ref={wrap}>
      <button
        type="button"
        className={clsx("viewbtn", count > 0 && "on")}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        More{count > 0 ? ` (${count})` : ""}
        <Icon name="chevron-down" />
      </button>
      {open ? <div className="viewmenu fm">{children}</div> : null}
    </div>
  );
}
