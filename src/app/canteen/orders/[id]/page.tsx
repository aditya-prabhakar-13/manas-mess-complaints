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
import { TopBar } from "@/components/TopBar";

export const dynamic = "force-dynamic";

// Order detail (REQ-35, REQ-36, NFR-07, NFR-08): server component only.
// Missing and foreign orders both 404 — the page never reveals that another
// student's order exists. ?placed / ?cancelled / ?cancel only pick a banner.

const STATUS_TAG: Record<string, string> = {
  placed: "tag tag-pink",
  accepted: "tag tag-ink",
  delivered: "tag tag-lime",
  rejected: "tag tag-error",
  cancelled: "tag tag-error",
};

const sentence = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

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

  // The tracker: Placed, Accepted, Delivered; a rejection or cancellation ends it.
  const timeline: Array<{ label: string; at: Date | null; stop?: boolean }> = [];
  timeline.push({ label: "Placed", at: order.placedAt });
  if (order.rejectedAt || order.cancelledAt) {
    if (order.acceptedAt) timeline.push({ label: "Accepted", at: order.acceptedAt });
    if (order.rejectedAt) timeline.push({ label: "Rejected", at: order.rejectedAt, stop: true });
    if (order.cancelledAt) timeline.push({ label: "Cancelled", at: order.cancelledAt, stop: true });
  } else {
    timeline.push({ label: "Accepted", at: order.acceptedAt ?? null });
    timeline.push({ label: "Delivered", at: order.deliveredAt ?? null });
  }
  const nowIndex = timeline.findIndex((t) => t.at === null);

  return (
    <>
      {isOpenStatus(order.status) && (
        <meta
          httpEquiv="refresh"
          content={`${ORDER_REFRESH_SECONDS};url=/canteen/orders/${order.id}`}
        />
      )}
      <TopBar
        area="Canteen"
        links={[
          { href: "/canteen", label: "Menu", plain: true },
          { href: "/canteen/orders", label: "My orders" },
          { href: "/", label: "Home" },
        ]}
      />
      <main id="main" className="page">
        <div className="wrap wrap-m stack-l">
          <div className="page-head" style={{ marginBottom: 0 }}>
            <div>
              <h1>Order {formatOrderNumber(order.id)}</h1>
              <p className="num">Placed {formatISTDateTime(order.placedAt)} IST</p>
            </div>
            <span className={STATUS_TAG[order.status] ?? "tag"}>
              {sentence(orderStatusLabel(order.status))}
            </span>
          </div>

          {placed && (
            <div className="alert alert-success" role="status">
              <strong>Order placed: {formatOrderNumber(order.id)}.</strong>
              Pay {formatInr(order.totalAmount)} in cash on delivery.
            </div>
          )}
          {cancelled && (
            <div className="alert alert-success" role="status">
              <strong>Order cancelled</strong>
            </div>
          )}
          {cancelFailed && (
            <div className="alert alert-error" role="alert">
              {ORDER_NOT_CANCELLABLE_MESSAGE}
            </div>
          )}

          {/* ── Status tracker ──────────────────────────────────── */}
          <section className="card" aria-labelledby="status-title">
            <h2 id="status-title" className="visually-hidden">
              Status
            </h2>
            <ol className="track">
              {timeline.map((t, i) => (
                <li
                  key={t.label}
                  className={t.at ? (t.stop ? "is-stop" : "is-done") : i === nowIndex ? "is-now" : undefined}
                  aria-current={i === nowIndex ? "step" : undefined}
                >
                  <strong>{t.label}</strong>
                  <span className="num">{t.at ? `${formatISTDateTime(t.at)} IST` : "Not yet"}</span>
                </li>
              ))}
            </ol>
            {order.rejectReason && (
              <p className="small" style={{ marginTop: "var(--space-md)" }}>
                Reason: {order.rejectReason}
              </p>
            )}
          </section>

          <div className="split">
            {/* ── Items ───────────────────────────────────────── */}
            <section className="card" aria-labelledby="items-title">
              <div className="card-head">
                <h2 id="items-title">Items</h2>
              </div>
              <ul className="lines">
                {order.items.map((item, i) => (
                  <li key={i}>
                    <span>
                      {item.portion === "half" ? "Half " : ""}
                      {item.itemNameSnapshot}
                      <span className="small muted num" style={{ display: "block" }}>
                        {item.quantity} × {formatInr(item.unitPrice)}
                      </span>
                    </span>
                    <span className="amt">{formatInr(item.unitPrice * item.quantity)}</span>
                  </li>
                ))}
              </ul>
              <div className="total">
                <span className="strong">Total</span>
                <span className="figure">{formatInr(order.totalAmount)}</span>
              </div>
              <p className="small muted" style={{ marginTop: "var(--space-xs)" }}>
                PAYMENT: Pay on Delivery (cash)
              </p>
            </section>

            {/* ── Delivery ────────────────────────────────────── */}
            <section className="panel stack" aria-labelledby="delivery-title">
              <h2 id="delivery-title">Delivery</h2>
              <dl className="kv">
                <div>
                  <dt>Deliver to</dt>
                  <dd>{order.blockRoomSnapshot}</dd>
                </div>
                <div>
                  <dt>Mobile</dt>
                  <dd className="num">{order.phone}</dd>
                </div>
                {order.deliveryNote && (
                  <div>
                    <dt>Note</dt>
                    <dd>{order.deliveryNote}</dd>
                  </div>
                )}
              </dl>
              {canTransition(order.status, "cancelled", "student") && (
                <form action={cancelOrderAction}>
                  <input type="hidden" name={ORDER_FIELDS.orderId} value={order.id} />
                  <button type="submit" className="btn btn-danger btn-block">
                    Cancel order
                  </button>
                </form>
              )}
            </section>
          </div>

          <div className="actions">
            <a href="/canteen" className="btn">
              Canteen menu
            </a>
          </div>
        </div>
      </main>
    </>
  );
}
