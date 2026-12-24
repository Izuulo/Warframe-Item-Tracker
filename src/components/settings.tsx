// The pieces every settings section is made of: a titled block of rows, each with a
// label, one line of explanation and its control on the right.
import { useState } from "react";
import { clsx } from "../lib/format";

export function Section({
  title,
  about,
  at,
  children,
}: {
  title: string;
  about?: React.ReactNode;
  /** For scrolling to the section. */
  at?: React.Ref<HTMLElement>;
  children: React.ReactNode;
}) {
  return (
    <section ref={at} className="set-sec">
      <h2>
        {title}
        {about ? <span className="muted">{about}</span> : null}
      </h2>
      {children}
    </section>
  );
}

export function Row({
  label,
  hint,
  children,
  flash,
  off,
}: {
  label: string;
  /** One short sentence under the label. Leave it out where the label says it all. */
  hint?: React.ReactNode;
  children?: React.ReactNode;
  /** Flash-highlight the row (arrived-at via a notification deep-link). */
  flash?: boolean;
  /** Dimmed: it only counts once the switch above it is on. */
  off?: boolean;
}) {
  return (
    <div className={clsx("set-row", flash && "flash", off && "off")}>
      <div className="set-l">
        <div className="set-k">{label}</div>
        {hint ? <div className="set-h">{hint}</div> : null}
      </div>
      <div className="set-c">{children}</div>
    </div>
  );
}

export function Switch({
  label,
  on,
  disabled,
  onChange,
}: {
  label: string;
  on: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      className="switch"
      aria-label={label}
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
    />
  );
}

/** One of a few choices, shown side by side. */
export function Seg({
  value,
  options,
  onChange,
}: {
  value: string;
  options: [string, string][];
  onChange: (v: string) => void;
}) {
  return (
    <div className="seg">
      {options.map(([v, l]) => (
        <button
          key={v}
          type="button"
          className="chip"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

/** A whole number that saves on Enter or when you leave the field. */
export function NumberField({
  label,
  value,
  unit,
  min = 0,
  max = Number.POSITIVE_INFINITY,
  disabled,
  onSave,
}: {
  label: string;
  value: number;
  unit: string;
  min?: number;
  max?: number;
  disabled?: boolean;
  onSave: (n: number) => void;
}) {
  // What is being typed; null shows the saved value.
  const [draft, setDraft] = useState<string | null>(null);
  const save = () => {
    const n = Math.round(Number(draft));
    // Clearing the field means 0 where 0 is allowed, else it keeps the saved value.
    if (draft !== null && Number.isFinite(n) && (draft !== "" || min === 0)) {
      const next = Math.min(max, Math.max(min, n));
      if (next !== value) onSave(next);
    }
    setDraft(null);
  };
  return (
    <span className="set-num">
      <input
        type="number"
        aria-label={label}
        min={min}
        value={draft ?? value}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      {unit}
    </span>
  );
}
