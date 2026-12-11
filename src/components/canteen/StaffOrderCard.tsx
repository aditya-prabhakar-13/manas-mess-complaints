import type { ReactNode } from "react";
import { formatInr } from "@/lib/canteen-menu-shared";
import { formatOrderNumber, orderStatusLabel, portionLabel } from "@/lib/canteen-orders-shared";
import { telHref, type StaffOrder } from "@/lib/canteen-desk";
import { ORDER_ID_ATTR, NEW_TAG_CLASS } from "@/lib/desk-live";
import { formatISTDateTime } from "@/lib/date-utils";

/**
 * Staff order card (REQ-37, REQ-39): server component shared by the desk and
 * history pages. Shows everything the canteen needs to verify and deliver an
 * order — customer, tap-to-call link, delivery location, items with HALF/FULL
 * portion, total to collect, status timestamps and reject reason.
 *
 * The root carries `data-order-id` and (when `showNewTag`) a hidden NEW tag
 * that the desk live-update component reveals. `children` render last (the
 * desk's action forms; history passes nothing). All text is React-escaped.
 */
interface StaffOrderCardProps {
  order: StaffOrder;
  showNewTag?: boolean;
  children?: ReactNode;
}

const headerStyle = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "8px",
};

const sectionLabelStyle = { fontSize: "0.85rem", letterSpacing: "0.05em", margin: "12px 0 4px" };
const lineStyle = { margin: "0 0 4px" };
const cellStyle = { padding: "4px 0" };

export function StaffOrderCard({ order, showNewTag = false, children }: StaffOrderCardProps) {
  const tel = telHref(order.phone);

  const timestamps: Array<{ label: string; at: Date }> = [];
  if (order.acceptedAt) timestamps.push({ label: "ACCEPTED", at: order.acceptedAt });
  if (order.deliveredAt) timestamps.push({ label: "DELIVERED", at: order.deliveredAt });
  if (order.rejectedAt) timestamps.push({ label: "REJECTED", at: order.rejectedAt });
  if (order.cancelledAt) timestamps.push({ label: "CANCELLED", at: order.cancelledAt });

  return (
    <div className="card" {...{ [ORDER_ID_ATTR]: order.id }}>
      <div className="card-header" style={headerStyle}>
        <span>
          {formatOrderNumber(order.id)}
          {showNewTag && (
            <span
              className={NEW_TAG_CLASS}
              style={{
                display: "none",
                marginLeft: 8,
                padding: "0 6px",
                background: "var(--fg)",
                color: "var(--bg)",
              }}
            >
              NEW
            </span>
          )}
        </span>
        <strong>{orderStatusLabel(order.status)}</strong>
      </div>

      <p style={{ ...lineStyle, fontSize: "0.9rem" }}>
        PLACED {formatISTDateTime(order.placedAt)} IST
      </p>

      {/* ── Customer ─────────────────────────────────────────── */}
      <div style={sectionLabelStyle}>CUSTOMER</div>
      <p style={lineStyle}>
        {order.nameSnapshot} · {order.rollNumber}
      </p>
      {tel !== null ? (
        <a
          className="btn"
          href={tel}
          style={{
            minHeight: 48,
            textDecoration: "none",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            margin: "4px 0 8px",
          }}
        >
          CALL CUSTOMER {order.phone}
        </a>
      ) : (
        <p style={lineStyle}>MOBILE {order.phone}</p>
      )}

      {/* ── Delivery ─────────────────────────────────────────── */}
      <div style={sectionLabelStyle}>DELIVERY</div>
      <p style={lineStyle}>DELIVER TO {order.blockRoomSnapshot}</p>
      {order.deliveryNote && (
        <p style={{ ...lineStyle, fontSize: "0.9rem" }}>NOTE: {order.deliveryNote}</p>
      )}

      {/* ── Items ────────────────────────────────────────────── */}
      <div style={sectionLabelStyle}>ITEMS</div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <tbody>
          {order.items.map((item, i) => (
            <tr key={i}>
              <td style={cellStyle}>
                {portionLabel(item.portion)} {item.itemNameSnapshot} × {item.quantity}
              </td>
              <td style={{ ...cellStyle, textAlign: "right", whiteSpace: "nowrap" }}>
                {formatInr(item.unitPrice * item.quantity)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p style={{ margin: "8px 0 4px" }}>
        <strong>COLLECT {formatInr(order.totalAmount)}</strong>
      </p>
      <p style={{ ...lineStyle, fontSize: "0.9rem" }}>PAY ON DELIVERY (CASH)</p>

      {/* ── Status timestamps ────────────────────────────────── */}
      {timestamps.length > 0 && (
        <div style={{ marginTop: "8px" }}>
          {timestamps.map((t) => (
            <p key={t.label} style={{ ...lineStyle, fontSize: "0.9rem" }}>
              {t.label} {formatISTDateTime(t.at)} IST
            </p>
          ))}
        </div>
      )}
      {order.rejectReason && (
        <p style={{ ...lineStyle, fontSize: "0.9rem" }}>REASON: {order.rejectReason}</p>
      )}

      {children}
    </div>
  );
}
