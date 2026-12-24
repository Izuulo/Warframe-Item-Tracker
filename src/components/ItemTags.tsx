import type { Trend } from "../lib/types";

/** A relic or part that no longer drops. */
export const VaultedTag = () => (
  <span className="itag" title="No longer farmable">
    Vaulted
  </span>
);

/** The short words after an item's name, shared by every screen that lists items:
 *  Hot = price trending up; Vaulted = no longer farmable; Listed = you have an
 *  active warframe.market sell order. Plain text, colored only where the color
 *  means something (`.itag*` in theme.css). */
export function ItemTags({
  trend,
  vaulted,
  listed,
}: {
  trend?: Trend | null;
  vaulted?: boolean;
  listed?: boolean;
}) {
  return (
    <>
      {trend === "up" ? <span className="itag itag-hot">Hot</span> : null}
      {vaulted ? <VaultedTag /> : null}
      {listed ? <span className="itag itag-listed">Listed</span> : null}
    </>
  );
}
