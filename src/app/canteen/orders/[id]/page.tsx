import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getVerifiedBoarderSession } from "@/lib/boarder-guard";
import { getStudentOrder } from "@/lib/canteen-orders-db";
import { formatInr } from "@/lib/canteen-menu-shared";
import {
  ORDER_FIELDS,
  ORDER_NOT_CANCELLABLE_MESSAGE,
  ORDER_REFRESH_SECONDS,
  canTransition,
  formatOrderNumber,
  isOpenStatus,
  orderStatusLabel,
  parseOrderId,
} from "@/lib/canteen-orders";
import { cancelOrderAction } from "@/actions/canteen-orders";
import { formatISTDateTime } from "@/lib/date-utils";

export const dynamic = "force-dynamic";

// Order detail (REQ-35, REQ-36, NFR-07, NFR-08): server component only.
// Missing and foreign orders both 404 — the page never reveals that another
// student's order exists. ?placed / ?cancelled / ?cancel only pick a banner.

const headerStyle = {
  display: "flex",
  justifyContent: "space-between",
  gap: "8px",
};

const navLinkStyle = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  textDecoration: "none",
  minHeight: "44px",
  marginBottom: "12px",
};

const cellStyle = { padding: "4px 0" };
const sectionLabelStyle = { fontSize: "0.85rem", letterSpacing: "0.05em", margin: "12px 0 4px" };

export default async function OrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getVerifiedBoarderSession();
  if (!session) {
    redirect("/login");
  }

  const orderId = parseOrderId((await params).id);
  if (orderId === null) {
    notFound();
  }
  // Scoped to the session student: another student's order is indistinguishable from a missing one.
  const order = await getStudentOrder(session.studentId, orderId);
  if (!order) {
    notFound();
  }

  const query = await searchParams;
  const placed = query.placed === "1";
  const cancelled = query.cancelled === "1";
  const cancelFailed = query.cancel === "failed";

  const timeline: Array<{ label: string; at: Date }> = [];
  timeline.push({ label: "PLACED", at: order.placedAt });
  if (order.acceptedAt) timeline.push({ label: "ACCEPTED", at: order.acceptedAt });
  if (order.deliveredAt) timeline.push({ label: "DELIVERED", at: order.deliveredAt });
  if (order.rejectedAt) timeline.push({ label: "REJECTED", at: order.rejectedAt });
  if (order.cancelledAt) timeline.push({ label: "CANCELLED", at: order.cancelledAt });

  return (
    <main className="page">
      {isOpenStatus(order.status) && (
        <meta
          httpEquiv="refresh"
          content={`${ORDER_REFRESH_SECONDS};url=/canteen/orders/${order.id}`}
        />
      )}
      <div className="container" style={{ maxWidth: "480px" }}>
        <div className="banner">
          <h1>MANAS HOSTEL</h1>
          <div className="subtitle">CANTEEN ORDER</div>
        </div>

        {placed && (
          <div className="alert alert-success" role="status">
            <strong>ORDER PLACED — {formatOrderNumber(order.id)}.</strong> Pay{" "}
            {formatInr(order.totalAmount)} in cash on delivery.
          </div>
        )}
        {cancelled && (
          <div className="alert alert-success" role="status">
            <strong>ORDER CANCELLED</strong>
          </div>
        )}
        {cancelFailed && (
          <div className="alert alert-error" role="alert">
            {ORDER_NOT_CANCELLABLE_MESSAGE}
          </div>
        )}

        <div className="card">
          <div className="card-header" style={headerStyle}>
            <span>{formatOrderNumber(order.id)}</span>
            <strong>{orderStatusLabel(order.status)}</strong>
          </div>

          {/* ── Status timeline ─────────────────────────────────── */}
          <div style={sectionLabelStyle}>STATUS</div>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <tbody>
              {timeline.map((t) => (
                <tr key={t.label}>
                  <td style={cellStyle}>{t.label}</td>
                  <td style={{ ...cellStyle, textAlign: "right", whiteSpace: "nowrap" }}>
                    {formatISTDateTime(t.at)} IST
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {order.rejectReason && (
            <p style={{ fontSize: "0.9rem", margin: "4px 0 0" }}>REASON: {order.rejectReason}</p>
          )}

          {/* ── Delivery ────────────────────────────────────────── */}
          <div style={sectionLabelStyle}>DELIVERY</div>
          <p style={{ margin: "0 0 4px" }}>DELIVER TO {order.blockRoomSnapshot}</p>
          {order.deliveryNote && (
            <p style={{ margin: "0 0 4px", fontSize: "0.9rem" }}>NOTE: {order.deliveryNote}</p>
          )}
          <p style={{ margin: "0 0 4px" }}>MOBILE {order.phone}</p>

          {/* ── Items ───────────────────────────────────────────── */}
          <div style={sectionLabelStyle}>ITEMS</div>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <tbody>
              {order.items.map((item, i) => (
                <tr key={i}>
                  <td style={cellStyle}>
                    {item.portion === "half" ? "HALF " : ""}
                    {item.itemNameSnapshot}
                    <br />
                    <span style={{ fontSize: "0.85rem" }}>
                      {item.quantity} × {formatInr(item.unitPrice)}
                    </span>
                  </td>
                  <td style={{ ...cellStyle, textAlign: "right", whiteSpace: "nowrap" }}>
                    {formatInr(item.unitPrice * item.quantity)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ margin: "8px 0" }}>
            <strong>TOTAL {formatInr(order.totalAmount)}</strong>
          </p>
          <p style={{ margin: 0, fontSize: "0.9rem" }}>PAYMENT: Pay on Delivery (cash)</p>
        </div>

        {canTransition(order.status, "cancelled", "student") && (
          <form action={cancelOrderAction} style={{ marginBottom: "12px" }}>
            <input type="hidden" name={ORDER_FIELDS.orderId} value={order.id} />
            <button type="submit" className="btn btn-outline" style={{ width: "100%" }}>
              CANCEL ORDER
            </button>
          </form>
        )}

        <Link href="/canteen/orders" className="btn btn-outline" style={navLinkStyle}>
          ← MY ORDERS
        </Link>
        <a href="/canteen" className="btn btn-outline" style={navLinkStyle}>
          ← CANTEEN MENU
        </a>
      </div>
    </main>
  );
}
