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
import { TopBar } from "@/components/TopBar";

export const dynamic = "force-dynamic";

// My Orders (REQ-35, NFR-07, NFR-08): server component only, no client JS.
// Live status comes from a 20 s <meta refresh> rendered only while an order is
// Placed/Accepted; Cancel is a plain form posting to the server action.

const STATUS_TAG: Record<string, string> = {
  placed: "tag tag-pink",
  accepted: "tag tag-ink",
  delivered: "tag tag-lime",
  rejected: "tag tag-error",
  cancelled: "tag tag-error",
};

const sentence = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

export default async function MyOrdersPage() {
  const session = await getVerifiedBoarderSession();
  if (!session) {
    redirect("/login");
  }

  // Only the session student's orders, newest first (limit 50).
  const orders = await listStudentOrders(session.studentId);
  const anyOpen = orders.some((o) => isOpenStatus(o.status));

  return (
    <>
      {anyOpen && <meta httpEquiv="refresh" content={String(ORDER_REFRESH_SECONDS)} />}
      <TopBar
        area="Canteen"
        links={[
          { href: "/canteen", label: "Menu", plain: true },
          { href: "/canteen/orders", label: "My orders" },
          { href: "/", label: "Home" },
        ]}
        current="/canteen/orders"
      />
      <main id="main" className="page">
        <div className="wrap wrap-m">
          <div className="page-head">
            <h1>My canteen orders</h1>
          </div>

          {orders.length === 0 ? (
            <div className="empty">
              <p>No orders yet.</p>
              <a href="/canteen" className="btn btn-primary">
                Order food
              </a>
            </div>
          ) : (
            <div className="grid">
              {orders.map((o) => (
                <article className="card stack" key={o.id} aria-label={formatOrderNumber(o.id)}>
                  <div className="row between">
                    <h2>{formatOrderNumber(o.id)}</h2>
                    <span className={STATUS_TAG[o.status] ?? "tag"}>
                      {sentence(orderStatusLabel(o.status))}
                    </span>
                  </div>
                  <p className="small muted num">Placed {formatISTDateTime(o.placedAt)} IST</p>
                  <ul className="lines">
                    {o.items.map((item, i) => (
                      <li key={i}>
                        <span>
                          {item.portion === "half" ? "Half " : ""}
                          {item.itemNameSnapshot} × {item.quantity}
                        </span>
                        <span className="amt">{formatInr(item.unitPrice * item.quantity)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="total">
                    <span className="small">Total, pay on delivery (cash)</span>
                    <span className="figure">{formatInr(o.totalAmount)}</span>
                  </div>
                  {o.status === "rejected" && o.rejectReason && (
                    <p className="small">Reason: {o.rejectReason}</p>
                  )}
                  <div className="actions">
                    <Link href={`/canteen/orders/${o.id}`} className="btn btn-sm">
                      Details
                    </Link>
                    {canTransition(o.status, "cancelled", "student") && (
                      <form action={cancelOrderAction}>
                        <input type="hidden" name={ORDER_FIELDS.orderId} value={o.id} />
                        <button type="submit" className="btn btn-sm btn-danger">
                          Cancel order
                        </button>
                      </form>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}

          <div className="actions" style={{ marginTop: "var(--space-lg)" }}>
            <a href="/canteen" className="btn">
              Canteen menu
            </a>
          </div>
        </div>
      </main>
    </>
  );
}
