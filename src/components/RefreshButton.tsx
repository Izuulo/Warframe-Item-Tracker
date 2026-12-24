import { useEffect, useState } from "react";
import { usePricesRefresh, usePricingProgress, useWorldstateHardReset } from "../hooks/queries";
import { ago, clsx } from "../lib/format";
import { Icon } from "./Icon";

/** Prices land every 45 seconds or so; past this the feed has stopped. */
const STALE_MS = 5 * 60_000;

/**
 * Refresh, and how fresh the prices are. The age sits in the tooltip and is only
 * written out when nothing new has arrived for a while (e.g. offline). On Rotation
 * the button throws away the cached world state and fetches it again instead.
 */
export function RefreshButton({ world }: { world: boolean }) {
  const refresh = usePricesRefresh();
  const wsReset = useWorldstateHardReset();
  const { data: progress } = usePricingProgress();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const last = progress?.last_price_sync;
  const age = last ? now - Date.parse(last) : null;
  const stale = age != null && age > STALE_MS;
  const busy = world ? wsReset.isPending : refresh.isPending || !!progress?.active;
  const title = world
    ? "Fetch the world state again"
    : `Refresh prices${age == null ? "" : ` (updated ${ago(last)})`}`;

  return (
    <>
      {stale ? <span className="top-note age">Prices from {ago(last)}</span> : null}
      <button
        type="button"
        className={clsx("icon-btn", busy && "spinning")}
        title={title}
        onClick={() => (world ? wsReset.mutate() : refresh.mutate({}))}
        disabled={world ? wsReset.isPending : refresh.isPending}
      >
        <Icon name="refresh" />
      </button>
    </>
  );
}
