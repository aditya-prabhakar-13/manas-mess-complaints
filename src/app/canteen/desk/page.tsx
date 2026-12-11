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
 * `staffActionsFor` allows for its status — plain `<form action>` buttons.
 * DeskLiveUpdates is the page's only client component (polling + beep).
 * The queue is capped (ACTIVE_QUEUE_CAP); when more open orders exist the
 * heading shows "n+" and a visible alert says more are waiting.
 */

const formRowStyle = {
  display: "flex",
  flexWrap: "wrap" as const,
  gap: "8px",
  marginTop: "12px",
};

const formStyle = { flex: "1 1 200px", minWidth: 0 };
const buttonStyle = { minHeight: "48px" };

function OrderActionForm({ order, target }: { order: StaffOrder; target: StaffTarget }) {
  const orderIdInput = <input type="hidden" name={DESK_FIELDS.orderId} value={order.id} />;

  switch (target) {
    case "accepted":
      return (
        <form action={acceptOrderAction} style={formStyle}>
          {orderIdInput}
          <button type="submit" className="btn" style={buttonStyle}>
            {STAFF_ACTION_LABELS.accepted}
          </button>
        </form>
      );
    case "delivered":
      return (
        <form action={deliverOrderAction} style={formStyle}>
          {orderIdInput}
          <button type="submit" className="btn" style={buttonStyle}>
            {STAFF_ACTION_LABELS.delivered}
          </button>
        </form>
      );
    case "rejected": {
      const reasonId = `reject-reason-${order.id}`;
      return (
        <form action={rejectOrderAction} style={formStyle}>
          {orderIdInput}
          <label htmlFor={reasonId} style={{ display: "block", fontSize: "0.85rem" }}>
            REJECT REASON (OPTIONAL)
          </label>
          <input
            id={reasonId}
            type="text"
            name={DESK_FIELDS.reason}
            maxLength={REJECT_REASON_MAX}
            placeholder="Reason (optional)"
            style={{ marginBottom: "8px" }}
          />
          <button type="submit" className="btn btn-outline" style={buttonStyle}>
            {STAFF_ACTION_LABELS.rejected}
          </button>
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

  const banner = (
    <div className="banner">
      <h1>MANAS HOSTEL</h1>
      <div className="subtitle">CANTEEN ORDER DESK</div>
    </div>
  );

  // Deactivated (but role-valid) account: do NOT redirect to /canteen/login —
  // the middleware would bounce it straight back here (loop).
  const staff = await getActiveCanteenStaff();
  if (!staff) {
    return (
      <main className="page">
        <div className="container" style={{ maxWidth: "720px" }}>
          {banner}
          <CanteenStaffNav currentPath="/canteen/desk" username={session.username} />
          <div className="alert alert-error" role="alert">
            ACCOUNT NOT ACTIVE — ask the hostel office to reactivate your canteen account.
          </div>
        </div>
      </main>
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
    <main className="page">
      <div className="container" style={{ maxWidth: "720px" }}>
        {banner}

        <CanteenStaffNav currentPath="/canteen/desk" username={staff.username} />

        {/* ── Open/Closed switch (prominent, top of page) ─────────── */}
        <CanteenStatusToggle {...status} action={setCanteenOpenAction} />

        {/* ── Result of the last staff action (whitelisted codes) ──── */}
        {notice && (
          <div
            className={notice.tone === "success" ? "alert alert-success" : "alert alert-error"}
            role={notice.tone === "success" ? "status" : "alert"}
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px",
              flexWrap: "wrap",
            }}
          >
            <span>{notice.text}</span>
            <Link href="/canteen/desk" style={{ fontSize: "0.85rem" }}>
              DISMISS
            </Link>
          </div>
        )}

        {/* ── Live updates (the page's only client component) ─────── */}
        <DeskLiveUpdates placedIds={placedIds} />

        {/* ── Active orders ───────────────────────────────────────── */}
        <h2 style={{ margin: "20px 0 4px" }}>{activeOrdersHeading(orders.length, truncated)}</h2>
        <p style={{ margin: "0 0 12px", fontSize: "0.9rem" }}>
          PLACED {placedIds.length} · ACCEPTED {acceptedCount}
        </p>

        {/* ── Queue cap: more open orders than the desk lists ─────── */}
        {capNotice && (
          <div className="alert alert-error" role="alert">
            {capNotice}
          </div>
        )}

        {orders.length === 0 ? (
          <div className="card">
            <p style={{ margin: 0 }}>No active orders.</p>
          </div>
        ) : (
          orders.map((o) => (
            <StaffOrderCard key={o.id} order={o} showNewTag>
              <div style={formRowStyle}>
                {staffActionsFor(o.status).map((t) => (
                  <OrderActionForm key={t} order={o} target={t} />
                ))}
              </div>
            </StaffOrderCard>
          ))
        )}

        <p style={{ fontSize: "0.85rem", marginTop: "12px" }}>
          New orders appear automatically (about every 15 s while this tab is visible).
        </p>
      </div>
    </main>
  );
}
