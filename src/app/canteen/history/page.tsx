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
 * filters, never from raw query text. No server actions or mutations here.
 */
const STATUS_LABELS: Record<(typeof HISTORY_STATUSES)[number], string> = {
  all: "All",
  delivered: "Delivered",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

function PageHead() {
  return (
    <div className="page-head">
      <div>
        <h1>Order history</h1>
        <p>Delivered, rejected and cancelled orders, newest first.</p>
      </div>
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
      <>
        <CanteenStaffNav currentPath="/canteen/history" username={session.username} />
        <main id="main" className="page">
          <div className="wrap wrap-m">
            <PageHead />
            <div className="alert alert-error">
              <strong>Account not active</strong>
              Ask the hostel office to reactivate your canteen account.
            </div>
          </div>
        </main>
      </>
    );
  }

  const filters = parseHistoryFilters(await searchParams);
  const result = await listOrderHistory(filters);

  return (
    <>
      <CanteenStaffNav currentPath="/canteen/history" username={session.username} />
      <main id="main" className="page">
        <div className="wrap">
          <PageHead />

          <div className="stack-l">
            {/* ── Filters (plain GET form, no CSRF token needed) ─────────── */}
            <form method="get" action="/canteen/history" className="panel">
              <div className="row" style={{ alignItems: "end" }}>
                <div className="field">
                  <label htmlFor="history-status">Status</label>
                  <select id="history-status" name="status" defaultValue={filters.status}>
                    {HISTORY_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="history-date">Date (IST)</label>
                  <input
                    id="history-date"
                    type="date"
                    name="date"
                    defaultValue={filters.date ?? ""}
                  />
                </div>
                <div className="actions">
                  <button type="submit" className="btn btn-ink">
                    Apply
                  </button>
                  <Link href="/canteen/history" className="btn btn-quiet">
                    Clear
                  </Link>
                </div>
              </div>
            </form>

            {/* ── Results ──────────────────────────────────────────────── */}
            <section className="stack" aria-label="Orders">
              <p className="muted">
                {result.total} order(s), page {result.page} of {result.totalPages}
              </p>

              {result.orders.length === 0 ? (
                <div className="empty">No orders match these filters.</div>
              ) : (
                <div className="grid">
                  {result.orders.map((o) => (
                    <StaffOrderCard key={o.id} order={o} />
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* ── Pagination (filter-preserving) ───────────────────────── */}
          <nav className="pagination" aria-label="History pages">
            {result.hasPrev && (
              <Link
                className="page-link"
                href={historyHref({ ...filters, page: result.page - 1 })}
              >
                Previous page
              </Link>
            )}
            <span className="page-link" aria-current="page">
              Page {result.page} of {result.totalPages}
            </span>
            {result.hasNext && (
              <Link
                className="page-link"
                href={historyHref({ ...filters, page: result.page + 1 })}
              >
                Next page
              </Link>
            )}
          </nav>
        </div>
      </main>
    </>
  );
}
