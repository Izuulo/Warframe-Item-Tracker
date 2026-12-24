// Compact toolbar dropdown — shared by the Inventory Category / Sort / View
// selectors. The button shows the current label; it opens a menu of options with a
// check on the active one and closes on outside click or select.
import { useEffect, useState } from "react";
import { clsx } from "../lib/format";
import { Icon, type IconName } from "./Icon";

/** Option tuple: [value, label, optionalIconName]. */
export type DropdownOption = readonly [string, string, IconName?];

export function Dropdown({
  icon,
  value,
  options,
  onChange,
  align = "left",
  title,
  disabled,
}: {
  icon?: IconName;
  value: string;
  options: readonly DropdownOption[];
  onChange: (value: string) => void;
  align?: "left" | "right";
  title?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [open]);

  const cur = options.find((o) => o[0] === value) ?? options[0];
  const btnIcon = cur[2] ?? icon; // per-option icon (View) wins, else the static prop

  return (
    // stopPropagation on the buttons keeps the opening click from reaching the
    // window outside-click listener (React flushes the effect mid-dispatch).
    <div className="viewsel">
      <button
        type="button"
        className="viewbtn"
        title={title}
        disabled={disabled}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
      >
        {btnIcon ? <Icon name={btnIcon} /> : null}
        {cur[1]}
        <Icon name="chevron-down" />
      </button>
      {open ? (
        <div className={clsx("viewmenu", align === "right" && "r")}>
          {options.map(([k, label, ic]) => (
            <button
              key={k}
              type="button"
              className={clsx("viewopt", k === value && "on")}
              onClick={(e) => {
                e.stopPropagation();
                onChange(k);
                setOpen(false);
              }}
            >
              {ic ? <Icon name={ic} /> : null}
              <span>{label}</span>
              {k === value ? <Icon name="check" /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
