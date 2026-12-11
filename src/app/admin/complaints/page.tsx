import { redirect } from "next/navigation";
import Link from "next/link";
import { getAdminSession } from "@/lib/auth";
import { db } from "@/db";
import { complaints } from "@/db/schema";
import { and, eq, ilike, or, desc, count } from "drizzle-orm";
import { AdminNav } from "../AdminNav";
import { ModerationComplaintCard } from "./ModerationComplaintCard";

export const dynamic = "force-dynamic";

interface AdminComplaintsPageProps {
  searchParams: Promise<{
    search?: string;
    meal?: string;
    status?: string;
    page?: string;
  }>;
}

const MEALS = [
  { value: "all", label: "All meals" },
  { value: "breakfast", label: "Breakfast" },
  { value: "lunch", label: "Lunch" },
  { value: "dinner", label: "Dinner" },
  { value: "gala_dinner", label: "Gala dinner" },
];

const STATUSES = [
  { value: "all", label: "All statuses" },
  { value: "active", label: "Active only" },
  { value: "deleted", label: "Deleted only" },
];

export default async function AdminComplaintsPage({
  searchParams,
}: AdminComplaintsPageProps) {
  const session = await getAdminSession();
  if (!session) {
    redirect("/admin/login");
  }

  const params = await searchParams;
  const currentSearch = params.search?.trim() || "";
  const currentMeal = params.meal || "all";
  const currentStatus = params.status || "all";
  const currentPage = Math.max(1, parseInt(params.page || "1", 10) || 1);
  const pageSize = 25;
  const offset = (currentPage - 1) * pageSize;

  // Build conditions
  const conditions = [];

  if (currentMeal !== "all") {
    conditions.push(eq(complaints.meal, currentMeal.toLowerCase()));
  }

  if (currentStatus === "active") {
    conditions.push(eq(complaints.isDeleted, false));
  } else if (currentStatus === "deleted") {
    conditions.push(eq(complaints.isDeleted, true));
  }

  if (currentSearch) {
    const pattern = `%${currentSearch}%`;
    conditions.push(
      or(
        ilike(complaints.rollNumber, pattern),
        ilike(complaints.nameSnapshot, pattern),
        ilike(complaints.complaintText, pattern)
      )
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  // Total count
  const [countResult] = await db
    .select({ count: count() })
    .from(complaints)
    .where(whereClause);

  const total = countResult?.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  // Rows
  const rows = await db
    .select()
    .from(complaints)
    .where(whereClause)
    .orderBy(desc(complaints.createdAt))
    .limit(pageSize)
    .offset(offset);

  function buildUrl(overrides: Record<string, string>) {
    const p = new URLSearchParams();
    if (currentSearch) p.set("search", currentSearch);
    if (currentMeal !== "all") p.set("meal", currentMeal);
    if (currentStatus !== "all") p.set("status", currentStatus);
    p.set("page", "1");

    for (const [k, v] of Object.entries(overrides)) {
      if (v === "all" || !v) {
        p.delete(k);
      } else {
        p.set(k, v);
      }
    }
    const qs = p.toString();
    return qs ? `/admin/complaints?${qs}` : "/admin/complaints";
  }

  return (
    <>
      <AdminNav currentPath="/admin/complaints" session={session} />
      <main id="main" className="page">
        <div className="wrap wrap-m">
          <div className="page-head">
            <div>
              <h1>Complaint moderation</h1>
              <p>
                Found {rows.length} of {total} total complaints. Page {currentPage} of {totalPages}.
              </p>
            </div>
          </div>

          <div className="stack-l">
            <div className="panel stack">
              <form method="get" action="/admin/complaints" className="row">
                <input
                  type="text"
                  name="search"
                  defaultValue={currentSearch}
                  placeholder="Search roll number, student name, complaint text..."
                  style={{ flex: 1 }}
                />
                {currentMeal !== "all" && (
                  <input type="hidden" name="meal" value={currentMeal} />
                )}
                {currentStatus !== "all" && (
                  <input type="hidden" name="status" value={currentStatus} />
                )}
                <button type="submit" className="btn">
                  Search
                </button>
              </form>

              <div className="row">
                {MEALS.map((m) => {
                  const isActive = currentMeal === m.value;
                  return (
                    <Link
                      key={m.value}
                      href={buildUrl({ meal: m.value })}
                      className={isActive ? "btn btn-sm btn-ink" : "btn btn-sm"}
                      aria-current={isActive ? "true" : undefined}
                    >
                      {m.label}
                    </Link>
                  );
                })}
              </div>

              <div className="row">
                {STATUSES.map((st) => {
                  const isActive = currentStatus === st.value;
                  return (
                    <Link
                      key={st.value}
                      href={buildUrl({ status: st.value })}
                      className={isActive ? "btn btn-sm btn-ink" : "btn btn-sm"}
                      aria-current={isActive ? "true" : undefined}
                    >
                      {st.label}
                    </Link>
                  );
                })}
              </div>
            </div>

            {rows.length === 0 ? (
              <div className="empty">
                No complaints match the current search or filters.
              </div>
            ) : (
              <div className="stack">
                {rows.map((c) => (
                  <ModerationComplaintCard key={c.id} complaint={c} />
                ))}
              </div>
            )}
          </div>

          {totalPages > 1 && (
            <nav className="pagination" aria-label="Pagination">
              {currentPage > 1 ? (
                <Link
                  href={buildUrl({ page: (currentPage - 1).toString() })}
                  className="page-link"
                >
                  Previous page
                </Link>
              ) : (
                <span className="page-link muted" aria-disabled="true">
                  Previous page
                </span>
              )}

              <span className="page-link" aria-current="page">
                Page {currentPage} of {totalPages}
              </span>

              {currentPage < totalPages ? (
                <Link
                  href={buildUrl({ page: (currentPage + 1).toString() })}
                  className="page-link"
                >
                  Next page
                </Link>
              ) : (
                <span className="page-link muted" aria-disabled="true">
                  Next page
                </span>
              )}
            </nav>
          )}
        </div>
      </main>
    </>
  );
}
