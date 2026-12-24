import { useEffect, useMemo, useRef, useState } from "react";
import {
  useItemDetail,
  useItemOrders,
  useRecommendedPrice,
  useWfmCreateOrder,
  useWfmUpdateOrder,
} from "../hooks/queries";
import { useEscape } from "../hooks/useEscape";
import { clsx, fmt, kindOf } from "../lib/format";
import { Icon } from "./Icon";
import { Fact, Glyph, Scrim } from "./ui";

/** When editing, the order is already posted: rank is fixed, only price/qty/visibility change. */
export interface ListingEdit {
  orderId: string;
  price: number | null;
  qty: number;
  visible: boolean;
}

/**
 * Create or edit a warframe.market sell order: what sellers ask and buyers pay
 * right now, one-click prices, the quantity, and how the price compares.
 */
export function ListingForm({
  slug,
  edit,
  initialRank,
  onClose,
}: {
  slug: string;
  edit?: ListingEdit;
  /** Preselect a rank in create mode (e.g. opened from a per-rank recommendation). */
  initialRank?: number;
  onClose: () => void;
}) {
  const { data: item } = useItemDetail(slug);
  const { data: orders } = useItemOrders(slug);
  // Closes whichever context opened it. When nested in the Drawer this fires
  // alongside the Drawer's guarded handler (both close just this form — harmless).
  useEscape(onClose);
  const create = useWfmCreateOrder();
  const update = useWfmUpdateOrder();
  const isEdit = edit != null;
  const ranked = !isEdit && item?.max_rank != null;

  const [price, setPrice] = useState<string>(edit?.price != null ? String(edit.price) : "");
  const [qty, setQty] = useState<string>(edit ? String(edit.qty) : "1");
  const [rank, setRank] = useState<number>(initialRank ?? 0);
  const [visible, setVisible] = useState<boolean>(edit?.visible ?? true);

  const ownedAtRank = useMemo(
    () => (r: number) => item?.ranks.find((x) => x.rank === r)?.qty ?? 0,
    [item],
  );
  // Median for the active context: rank-specific when ranked, else the headline.
  const medianFor = useMemo(
    () => (r: number) =>
      (ranked ? item?.ranks.find((x) => x.rank === r)?.median : null) ?? item?.median_plat ?? null,
    [item, ranked],
  );

  const lowestAsk = orders?.best_sell ?? null;
  const bestBid = orders?.best_buy ?? null;
  const median = medianFor(rank);
  const owned = ranked ? ownedAtRank(rank) : (item?.owned_qty ?? 0);

  // Lowball-resistant recommended ask, computed in Rust from the robust order-book
  // low (median of cheapest 5) + the normal trade median — never chases a troll down.
  const { data: recommended } = useRecommendedPrice(slug, ranked ? rank : null);

  // Auto-fill the price with the recommended value until the user edits it (create
  // mode only). Resetting `touched` on a rank change lets the new rank's recommended
  // repopulate. `recommended` is keyed by (slug, rank) so it refetches per rank.
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!isEdit && !touched && recommended != null) setPrice(String(recommended));
  }, [isEdit, touched, recommended]);

  // Prefill quantity to what's owned, once item data arrives (create mode only).
  const qtyPrefilled = useRef(false);
  useEffect(() => {
    if (isEdit || qtyPrefilled.current || !item) return;
    qtyPrefilled.current = true;
    if (owned > 0) setQty(String(owned));
  }, [isEdit, item, owned]);

  const editPrice = (v: string) => {
    setTouched(true);
    setPrice(v);
  };

  const onRankChange = (r: number) => {
    setRank(r);
    setTouched(false); // let the new rank's recommended repopulate the price
    const o = ownedAtRank(r);
    if (o > 0) setQty(String(o));
  };

  const p = Number.parseInt(price, 10);
  const q = Number.parseInt(qty, 10);
  const valid = Number.isFinite(p) && p > 0 && Number.isFinite(q) && q >= 1;
  const pending = create.isPending || update.isPending;
  const err = create.error ?? update.error;
  const total = valid ? p * q : null;

  // Position of the chosen price relative to the live lowest ask.
  let posNote: string | null = null;
  let posCls = "muted";
  if (Number.isFinite(p) && p > 0 && lowestAsk != null) {
    if (p < lowestAsk) {
      posNote = `${fmt(lowestAsk - p)}p below the lowest seller`;
      posCls = "pos";
    } else if (p === lowestAsk) {
      posNote = "same as the lowest seller";
      posCls = "pos";
    } else {
      posNote = `${fmt(p - lowestAsk)}p above the lowest seller`;
      posCls = "neg";
    }
  }

  const chips: { label: string; value: number }[] = [];
  if (recommended) chips.push({ label: `Best ${fmt(recommended)}`, value: recommended });
  if (lowestAsk != null) {
    chips.push({ label: `Match ${fmt(lowestAsk)}`, value: lowestAsk });
    if (lowestAsk > 1)
      chips.push({ label: `Undercut ${fmt(lowestAsk - 1)}`, value: lowestAsk - 1 });
  }
  if (median != null) chips.push({ label: `Usual ${fmt(median)}`, value: median });

  const submit = () => {
    if (!valid) return;
    if (isEdit) {
      update.mutate(
        { orderId: edit.orderId, platinum: p, quantity: q, visible },
        { onSuccess: onClose },
      );
    } else {
      create.mutate(
        { slug, platinum: p, quantity: q, rank: ranked ? rank : null, visible },
        { onSuccess: onClose },
      );
    }
  };

  return (
    <Scrim onClose={onClose}>
      <div className="modal lf-modal">
        <div className="modal-h">
          <h2>{isEdit ? "Edit listing" : "List for sale"}</h2>
          <span style={{ flex: 1 }} />
          <button type="button" className="x" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>

        {/* Item identity */}
        <div className="lf-head">
          <Glyph thumb={item?.thumbnail_url} />
          <div className="lf-id">
            <span className="lf-name">{item?.display_name ?? "Loading…"}</span>
            <span className="lf-meta">
              {item ? kindOf(item.part_type, item.category) : ""}
              {item && owned > 0 ? `, you own ${owned}` : ""}
            </span>
          </div>
        </div>

        <div className="dgrid">
          <Fact
            k="Sellers ask"
            v={lowestAsk == null ? null : `${fmt(lowestAsk)}p`}
            more={orders ? `${fmt(orders.sellers)} selling` : null}
          />
          <Fact
            k="Buyers pay"
            v={bestBid == null ? null : `${fmt(bestBid)}p`}
            more={orders ? `${fmt(orders.buyers)} buying` : null}
          />
          <Fact k="Usual price" v={median == null ? null : `${fmt(median)}p`} />
          <Fact k="You own" v={fmt(owned)} />
        </div>

        <div className="lf-body">
          {ranked && item ? (
            <label className="lf-row">
              <span className="lf-label">Rank</span>
              <select
                className="lf-select"
                value={rank}
                onChange={(e) => onRankChange(Number.parseInt(e.target.value, 10))}
              >
                {Array.from({ length: (item.max_rank ?? 0) + 1 }, (_, r) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: r IS the rank — a stable identity, not a position
                  <option key={r} value={r}>
                    {r === 0 ? "Unranked" : `Rank ${r}`}
                    {r === item.max_rank ? " (max)" : ""}
                    {ownedAtRank(r) > 0 ? `, you own ${ownedAtRank(r)}` : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div className="lf-row">
            <label className="lf-label" htmlFor="lf-price">
              Price
            </label>
            <input
              id="lf-price"
              className="lf-qty"
              type="number"
              min={1}
              value={price}
              onChange={(e) => editPrice(e.target.value)}
              autoFocus
            />
            {chips.map((c) => (
              <button
                key={c.label}
                type="button"
                className="chip"
                aria-pressed={p === c.value}
                onClick={() => editPrice(String(c.value))}
              >
                {c.label}
              </button>
            ))}
          </div>
          <div className="lf-row">
            <label className="lf-label" htmlFor="lf-qty">
              Quantity
            </label>
            <input
              id="lf-qty"
              className="lf-qty"
              type="number"
              min={1}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
            {owned > 1 ? (
              <button
                type="button"
                className="chip"
                aria-pressed={q === owned}
                onClick={() => setQty(String(owned))}
              >
                All {fmt(owned)}
              </button>
            ) : null}
          </div>
          <label className="lf-row">
            <span className="lf-label">Visible</span>
            <input
              type="checkbox"
              checked={visible}
              onChange={(e) => setVisible(e.target.checked)}
            />
            <span className="muted">Buyers can see it</span>
          </label>
        </div>

        <div className="modal-f">
          <div className="info">
            {err ? (
              <span className="neg">{(err as Error).message}</span>
            ) : total != null ? (
              <>
                <b>{fmt(total)}p</b> {posNote ? <span className={posCls}>{posNote}</span> : null}
              </>
            ) : null}
          </div>
          <span className="sp" />
          <button type="button" className="btn" onClick={onClose} disabled={pending}>
            Cancel
          </button>
          <button type="button" className="btn pri" onClick={submit} disabled={!valid || pending}>
            {pending ? "Saving…" : isEdit ? "Save changes" : "Post listing"}
          </button>
        </div>
      </div>
    </Scrim>
  );
}
