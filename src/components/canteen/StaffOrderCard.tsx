import type { ReactNode } from "react";
import { formatInr } from "@/lib/canteen-menu-shared";
import { formatOrderNumber, orderStatusLabel, portionLabel } from "@/lib/canteen-orders-shared";
import { telHref, type StaffOrder } from "@/lib/canteen-desk";
import { ORDER_ID_ATTR, NEW_TAG_CLASS } from "@/lib/desk-live";
import { formatISTDateTime } from "@/lib/date-utils";

/**
 * Staff order card (REQ-37, REQ-39): server component shared by the desk and
 * history pages. Shows everything the canteen needs to verify and deliver an
 * order: delivery location, items with Half/Full portion, total to collect,
 * customer with a tap-to-call link, status timestamps and reject reason.
 *
 * The root carries `data-order-id` and (when `showNewTag`) a hidden New tag
 * that the desk live-update component reveals. `children` render last (the
 * desk's action forms; history passes nothing). All text is React-escaped.
 */
interface StaffOrderCardProps {
  order: StaffOrder;
  showNewTag?: boolean;
  children?: ReactNode;
}

/** Status tag colour: pink for a new order, ink accepted, lime delivered, error otherwise. */
const STATUS_TAG: Record<string, string> = {
  placed: "tag tag-pink",
  accepted: "tag tag-ink",
  delivered: "tag tag-lime",
  rejected: "tag tag-error",
  cancelled: "tag tag-error",
};

/** "PLACED" to "Placed": the shared labels are upper case, the UI is sentence case. */
function sentence(label: string): string {
  return label.charAt(0) + label.slice(1).toLowerCase();
}

export function StaffOrderCard({ order, showNewTag = false, children }: StaffOrderCardProps) {
  const tel = telHref(order.phone);

  const timestamps: Array<{ label: string; at: Date }> = [{ label: "Placed", at: order.placedAt }];
  if (order.acceptedAt) timestamps.push({ label: "Accepted", at: order.acceptedAt });
  if (order.deliveredAt) timestamps.push({ label: "Delivered", at: order.deliveredAt });
  if (order.rejectedAt) timestamps.push({ label: "Rejected", at: order.rejectedAt });
  if (order.cancelledAt) timestamps.push({ label: "Cancelled", at: order.cancelledAt });

  return (
    <div className="card" {...{ [ORDER_ID_ATTR]: order.id }}>
      <div className="card-head">
        <div className="row">
          <h3>Order {formatOrderNumber(order.id)}</h3>
          {showNewTag && (
            <span className={`${NEW_TAG_CLASS} tag tag-lime`} style={{ display: "none" }}>
              New
            </span>
          )}
        </div>
        <span className={STATUS_TAG[order.status] ?? "tag"}>
          {sentence(orderStatusLabel(order.status))}
        </span>
      </div>

      <div className="stack">
        {/* ── Delivery ─────────────────────────────────────────── */}
        <div>
          <p className="small muted">Deliver to</p>
          <p className="figure">{order.blockRoomSnapshot}</p>
        </div>

        {/* ── Items ────────────────────────────────────────────── */}
        <div>
          <ul className="lines">
            {order.items.map((item, i) => (
              <li key={i}>
                <span>
                  {sentence(portionLabel(item.portion))} {item.itemNameSnapshot} × {item.quantity}
                </span>
                <span className="amt">{formatInr(item.unitPrice * item.quantity)}</span>
              </li>
            ))}
          </ul>
          <div className="total">
            <span>
              <span className="strong">Collect</span>
              <span className="small muted"> Pay on delivery (cash)</span>
            </span>
            <span className="figure">{formatInr(order.totalAmount)}</span>
          </div>
        </div>

        {/* ── Customer ─────────────────────────────────────────── */}
        <div className="stack">
          <p className="row">
            <span className="strong">{order.nameSnapshot}</span>
            <span className="mono">{order.rollNumber}</span>
          </p>
          {tel !== null ? (
            <a className="btn btn-block" href={tel}>
              Call customer {order.phone}
            </a>
          ) : (
            <p>Mobile {order.phone}</p>
          )}
          {order.deliveryNote && (
            <p className="small">
              <span className="strong">Note:</span> {order.deliveryNote}
            </p>
          )}
        </div>

        {/* ── Status timestamps (IST) ──────────────────────────── */}
        <dl className="kv small">
          {timestamps.map((t) => (
            <div key={t.label}>
              <dt>{t.label}</dt>
              <dd>{formatISTDateTime(t.at)} IST</dd>
            </div>
          ))}
        </dl>
        {order.rejectReason && (
          <p className="small">
            <span className="strong">Reason:</span> {order.rejectReason}
          </p>
        )}

        {children}
      </div>
    </div>
  );
}
