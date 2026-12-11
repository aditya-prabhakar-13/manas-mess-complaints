import { redirect } from "next/navigation";
import Link from "next/link";
import { getVerifiedBoarderSession } from "@/lib/boarder-guard";
import { listStudentOrders } from "@/lib/canteen-orders-db";
import { formatInr } from "@/lib/canteen-menu-shared";
import {
  ORDER_FIELDS,
  ORDER_REFRESH_SECONDS,
  canTransition,
  formatOrderNumber,
  isOpenStatus,
  orderStatusLabel,
} from "@/lib/canteen-orders";
import { cancelOrderAction } from "@/actions/canteen-orders";
import { formatISTDateTime } from "@/lib/date-utils";

export const dynamic = "force-dynamic";

// My Orders (REQ-35, NFR-07, NFR-08): server component only, no client JS.
// Live status comes from a 20 s <meta refresh> rendered only while an order is
// Placed/Accepted; Cancel is a plain form posting to the server action.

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

export default async function MyOrdersPage() {
  const session = await getVerifiedBoarderSession();
  if (!session) {
    redirect("/login");
  }

  // Only the session student's orders, newest first (limit 50).
  const orders = await listStudentOrders(session.studentId);
  const anyOpen = orders.some((o) => isOpenStatus(o.status));

  return (
    <main className="page">
      {anyOpen && <meta httpEquiv="refresh" content={String(ORDER_REFRESH_SECONDS)} />}
      <div className="container" style={{ maxWidth: "480px" }}>
        <div className="banner">
          <h1>MANAS HOSTEL</h1>
          <div className="subtitle">MY CANTEEN ORDERS</div>
        </div>

        {orders.length === 0 ? (
          <div className="card">
            <p style={{ fontSize: "0.95rem", marginBottom: "12px" }}>[NO ORDERS YET]</p>
            <a href="/canteen" className="btn" style={{ ...navLinkStyle, marginBottom: 0 }}>
              ORDER FOOD
            </a>
          </div>
        ) : (
          orders.map((o) => (
            <div className="card" key={o.id}>
              <div className="card-header" style={headerStyle}>
                <span>{formatOrderNumber(o.id)}</span>
                <strong>{orderStatusLabel(o.status)}</strong>
              </div>
              <p style={{ fontSize: "0.9rem", marginBottom: "8px" }}>
                PLACED {formatISTDateTime(o.placedAt)} IST
              </p>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <tbody>
                  {o.items.map((item, i) => (
                    <tr key={i}>
                      <td style={cellStyle}>
                        {item.portion === "half" ? "HALF " : ""}
                        {item.itemNameSnapshot} × {item.quantity}
                      </td>
                      <td style={{ ...cellStyle, textAlign: "right", whiteSpace: "nowrap" }}>
                        {formatInr(item.unitPrice * item.quantity)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p style={{ margin: "8px 0" }}>
                <strong>TOTAL {formatInr(o.totalAmount)} — PAY ON DELIVERY (CASH)</strong>
              </p>
              {o.status === "rejected" && o.rejectReason && (
                <p style={{ fontSize: "0.9rem", marginBottom: "8px" }}>REASON: {o.rejectReason}</p>
              )}
              <Link
                href={`/canteen/orders/${o.id}`}
                className="btn btn-outline"
                style={{ ...navLinkStyle, marginBottom: "8px" }}
              >
                DETAILS →
              </Link>
              {canTransition(o.status, "cancelled", "student") && (
                <form action={cancelOrderAction}>
                  <input type="hidden" name={ORDER_FIELDS.orderId} value={o.id} />
                  <button type="submit" className="btn btn-outline" style={{ width: "100%" }}>
                    CANCEL ORDER
                  </button>
                </form>
              )}
            </div>
          ))
        )}

        <a href="/canteen" className="btn btn-outline" style={navLinkStyle}>
          ← CANTEEN MENU
        </a>
        <Link href="/" className="btn btn-outline" style={navLinkStyle}>
          ← HOME
        </Link>
      </div>
    </main>
  );
}
