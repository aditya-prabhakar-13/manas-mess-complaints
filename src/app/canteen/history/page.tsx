import Link from "next/link";
import { redirect } from "next/navigation";
import { getCanteenSession } from "@/lib/auth";
import { getActiveCanteenStaff } from "@/lib/canteen-guard";
import { HISTORY_STATUSES, historyHref, parseHistoryFilters } from "@/lib/canteen-desk";
import { listOrderHistory } from "@/lib/canteen-desk-db";
import { CanteenStaffNav } from "@/components/canteen/CanteenStaffNav";
import { StaffOrderCard } from "@/components/canteen/StaffOrderCard";

export const dynamic = "force-dynamic";

/**
 * Canteen order history (REQ-39, NFR-07, NFR-08): Delivered, Rejected and
 * Cancelled orders, newest first by terminal time, 25 per page.
 *
 * Server component with no client JS. Filters are a plain GET form; every query
 * value goes through `parseHistoryFilters`, so bad values fall back to defaults
 * and never throw. Prev/Next hrefs are built by `historyHref` from the parsed
 * filters — never from raw query text. No server actions or mutations here.
 */
const STATUS_LABELS: Record<(typeof HISTORY_STATUSES)[number], string> = {
  all: "ALL",
  delivered: "DELIVERED",
  rejected: "REJECTED",
  cancelled: "CANCELLED",
};

const dateInputStyle = {
  width: "100%",
  minHeight: "var(--tap-target)",
  padding: "8px 12px",
  border: "var(--border)",
  backgroundColor: "var(--bg)",
  color: "var(--fg)",
  fontFamily: "var(--font)",
  fontSize: "1.1rem",
};

function Banner() {
  return (
    <div className="banner">
      <h1>MANAS HOSTEL</h1>
      <div className="subtitle">CANTEEN — ORDER HISTORY</div>
    </div>
  );
}

export default async function CanteenHistoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getCanteenSession();
  if (!session) {
    redirect("/canteen/login");
  }

  const staff = await getActiveCanteenStaff();
  if (!staff) {
    return (
      <main className="page">
        <div className="container" style={{ maxWidth: "720px" }}>
          <Banner />
          <CanteenStaffNav currentPath="/canteen/history" username={session.username} />
          <div className="alert alert-error">
            ACCOUNT NOT ACTIVE — ask the hostel office to reactivate your canteen account.
          </div>
        </div>
      </main>
    );
  }

  const filters = parseHistoryFilters(await searchParams);
  const result = await listOrderHistory(filters);

  return (
    <main className="page">
      <div className="container" style={{ maxWidth: "720px" }}>
        <Banner />

        <CanteenStaffNav currentPath="/canteen/history" username={session.username} />

        {/* ── Filters (plain GET form, no CSRF token needed) ─────────── */}
        <div className="card">
          <div className="card-header">
            <span>FILTER</span>
          </div>
          <form method="get" action="/canteen/history">
            <div className="field">
              <label htmlFor="history-status">STATUS</label>
              <select id="history-status" name="status" defaultValue={filters.status}>
                {HISTORY_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="history-date">DATE (IST)</label>
              <input
                id="history-date"
                type="date"
                name="date"
                defaultValue={filters.date ?? ""}
                style={dateInputStyle}
              />
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <button type="submit" className="btn" style={{ flex: 1, minHeight: 44 }}>
                APPLY
              </button>
              <Link
                href="/canteen/history"
                className="btn btn-outline"
                style={{ flex: 1, minHeight: 44, textDecoration: "none" }}
              >
                CLEAR
              </Link>
            </div>
          </form>
        </div>

        {/* ── Results ──────────────────────────────────────────────── */}
        <p style={{ margin: "16px 0 12px" }}>
          {result.total} ORDER(S) · PAGE {result.page} OF {result.totalPages}
        </p>

        {result.orders.length === 0 ? (
          <div className="card">
            <p style={{ margin: 0 }}>No orders match these filters.</p>
          </div>
        ) : (
          result.orders.map((o) => <StaffOrderCard key={o.id} order={o} />)
        )}

        {/* ── Pagination (filter-preserving) ───────────────────────── */}
        <nav className="pagination" aria-label="History pages">
          {result.hasPrev && (
            <Link
              className="page-link"
              href={historyHref({ ...filters, page: result.page - 1 })}
            >
              ← PREV
            </Link>
          )}
          <span>
            PAGE {result.page} OF {result.totalPages}
          </span>
          {result.hasNext && (
            <Link
              className="page-link"
              href={historyHref({ ...filters, page: result.page + 1 })}
            >
              NEXT →
            </Link>
          )}
        </nav>
      </div>
    </main>
  );
}
