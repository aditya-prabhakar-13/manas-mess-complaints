import Link from "next/link";
import { redirect } from "next/navigation";
import { getCanteenSession } from "@/lib/auth";
import { getActiveCanteenStaff } from "@/lib/canteen-guard";
import { getCanteenStatus } from "@/lib/canteen-menu-db";
import { listActiveOrders } from "@/lib/canteen-desk-db";
import {
  DESK_FIELDS,
  REJECT_REASON_MAX,
  STAFF_ACTION_LABELS,
  activeOrdersHeading,
  activeQueueCapNotice,
  parseDeskNotice,
  staffActionsFor,
  type StaffOrder,
  type StaffTarget,
} from "@/lib/canteen-desk";
import { setCanteenOpenAction } from "@/actions/canteen-menu";
import {
  acceptOrderAction,
  deliverOrderAction,
  rejectOrderAction,
} from "@/actions/canteen-desk";
import { CanteenStaffNav } from "@/components/canteen/CanteenStaffNav";
import { CanteenStatusToggle } from "@/components/canteen/CanteenStatusToggle";
import { StaffOrderCard } from "@/components/canteen/StaffOrderCard";
import { DeskLiveUpdates } from "@/components/canteen/DeskLiveUpdates";

export const dynamic = "force-dynamic";

/**
 * Live canteen order desk (REQ-37, REQ-38, NFR-07, NFR-08).
 *
 * Server component. The Open/Closed switch stays first (SPEC §6). Every
 * Placed/Accepted order is listed oldest first with only the buttons
 * `staffActionsFor` allows for its status: plain `<form action>` buttons.
 * DeskLiveUpdates is the page's only client component (polling + beep).
 * The queue is capped (ACTIVE_QUEUE_CAP); when more open orders exist the
 * heading shows "n+" and a visible alert says more are waiting.
 */

/** "MARK DELIVERED" to "Mark delivered": the shared labels are upper case, the UI is sentence case. */
function actionLabel(target: StaffTarget): string {
  const label = STAFF_ACTION_LABELS[target];
  return label.charAt(0) + label.slice(1).toLowerCase();
}

function OrderActionForm({ order, target }: { order: StaffOrder; target: StaffTarget }) {
  const orderIdInput = <input type="hidden" name={DESK_FIELDS.orderId} value={order.id} />;

  switch (target) {
    case "accepted":
      return (
        <form action={acceptOrderAction}>
          {orderIdInput}
          <button type="submit" className="btn btn-primary btn-block">
            {actionLabel("accepted")}
          </button>
        </form>
      );
    case "delivered":
      return (
        <form action={deliverOrderAction}>
          {orderIdInput}
          <button type="submit" className="btn btn-primary btn-block">
            {actionLabel("delivered")}
          </button>
        </form>
      );
    case "rejected": {
      const reasonId = `reject-reason-${order.id}`;
      return (
        <form action={rejectOrderAction} className="field">
          {orderIdInput}
          <label htmlFor={reasonId}>Reject reason (optional)</label>
          <input
            id={reasonId}
            type="text"
            name={DESK_FIELDS.reason}
            maxLength={REJECT_REASON_MAX}
            placeholder="Reason (optional)"
          />
          <div className="actions">
            <button type="submit" className="btn btn-danger">
              {actionLabel("rejected")}
            </button>
          </div>
        </form>
      );
    }
  }
}

export default async function CanteenDeskPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getCanteenSession();
  if (!session) {
    redirect("/canteen/login");
  }

  // Deactivated (but role-valid) account: do NOT redirect to /canteen/login:
  // the middleware would bounce it straight back here (loop).
  const staff = await getActiveCanteenStaff();
  if (!staff) {
    return (
      <>
        <CanteenStaffNav currentPath="/canteen/desk" username={session.username} />
        <main id="main" className="page">
          <div className="wrap wrap-m">
            <div className="page-head">
              <div>
                <h1>Order desk</h1>
              </div>
            </div>
            <div className="alert alert-error" role="alert">
              <strong>Account not active</strong>
              Ask the hostel office to reactivate your canteen account.
            </div>
          </div>
        </main>
      </>
    );
  }

  const [status, { orders, truncated }] = await Promise.all([
    getCanteenStatus(),
    listActiveOrders(),
  ]);
  const notice = parseDeskNotice(await searchParams);
  const capNotice = activeQueueCapNotice(truncated);
  const placedIds = orders.filter((o) => o.status === "placed").map((o) => o.id);
  const acceptedCount = orders.filter((o) => o.status === "accepted").length;

  return (
    <>
      <CanteenStaffNav currentPath="/canteen/desk" username={staff.username} />
      <main id="main" className="page">
        <div className="wrap">
          <div className="page-head">
            <div>
              <h1>Order desk</h1>
              <p>New orders appear automatically (about every 15 s while this tab is visible).</p>
            </div>
          </div>

          <div className="stack-l">
            {/* ── Open/Closed switch (first) and live updates ─────────── */}
            <div className="grid">
              <CanteenStatusToggle {...status} action={setCanteenOpenAction} />
              {/* The page's only client component */}
              <DeskLiveUpdates placedIds={placedIds} />
            </div>

            {/* ── Result of the last staff action (whitelisted codes) ──── */}
            {notice && (
              <div
                className={notice.tone === "success" ? "alert alert-success" : "alert alert-error"}
                role={notice.tone === "success" ? "status" : "alert"}
              >
                <div className="row between">
                  <span>{notice.text}</span>
                  <Link href="/canteen/desk" className="btn btn-quiet btn-sm">
                    Dismiss
                  </Link>
                </div>
              </div>
            )}

            {/* ── Active orders ───────────────────────────────────────── */}
            <section className="stack" aria-labelledby="active-orders-heading">
              <div className="row between">
                <h2 id="active-orders-heading">{activeOrdersHeading(orders.length, truncated)}</h2>
                <div className="row">
                  <span className="tag tag-pink">Placed {placedIds.length}</span>
                  <span className="tag tag-ink">Accepted {acceptedCount}</span>
                </div>
              </div>

              {/* ── Queue cap: more open orders than the desk lists ─────── */}
              {capNotice && (
                <div className="alert alert-error" role="alert">
                  {capNotice}
                </div>
              )}

              {orders.length === 0 ? (
                <div className="empty">No active orders.</div>
              ) : (
                <div className="grid">
                  {orders.map((o) => (
                    <StaffOrderCard key={o.id} order={o} showNewTag>
                      <div className="stack">
                        {staffActionsFor(o.status).map((t) => (
                          <OrderActionForm key={t} order={o} target={t} />
                        ))}
                      </div>
                    </StaffOrderCard>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </main>
    </>
  );
}
