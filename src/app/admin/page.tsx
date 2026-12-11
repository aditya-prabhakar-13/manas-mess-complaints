import { redirect } from "next/navigation";
import Link from "next/link";
import { getAdminSession } from "@/lib/auth";
import { db } from "@/db";
import {
  students,
  complaints,
  smcUsers,
  admins,
  lockouts,
  galaDates,
  canteenUsers,
} from "@/db/schema";
import { count, eq, gt } from "drizzle-orm";
import { AdminNav } from "./AdminNav";
import { AdminManagePanel } from "./AdminManagePanel";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const session = await getAdminSession();
  if (!session) {
    redirect("/admin/login");
  }

  // 1. Fetch system metrics
  const [
    [studentCount],
    [complaintCount],
    [smcCount],
    [lockoutCount],
    [galaCount],
    [canteenCount],
  ] =
    await Promise.all([
      db.select({ count: count() }).from(students).where(eq(students.isActive, true)),
      db.select({ count: count() }).from(complaints),
      db.select({ count: count() }).from(smcUsers).where(eq(smcUsers.isActive, true)),
      db.select({ count: count() }).from(lockouts).where(gt(lockouts.lockedUntil, new Date())),
      db.select({ count: count() }).from(galaDates),
      db.select({ count: count() }).from(canteenUsers).where(eq(canteenUsers.isActive, true)),
    ]);

  // 2. Fetch admin list
  const allAdmins = await db.select().from(admins).orderBy(admins.id);

  const lockoutTotal = lockoutCount?.count ?? 0;

  return (
    <>
      <AdminNav currentPath="/admin" session={session} />
      <main id="main" className="page">
        <div className="wrap">
          <div className="page-head">
            <h1>Administration dashboard</h1>
          </div>

          <div className="stack-l">
            <section className="card stack">
              <dl className="stats">
                <div className="stat">
                  <dt>Active students</dt>
                  <dd>{studentCount?.count ?? 0}</dd>
                </div>
                <div className="stat">
                  <dt>Total complaints</dt>
                  <dd>{complaintCount?.count ?? 0}</dd>
                </div>
                <div className="stat">
                  <dt>Active SMC users</dt>
                  <dd>{smcCount?.count ?? 0}</dd>
                </div>
                <div className="stat">
                  <dt>Active canteen staff</dt>
                  <dd>{canteenCount?.count ?? 0}</dd>
                </div>
                <div className="stat">
                  <dt>Active lockouts</dt>
                  <dd className={lockoutTotal > 0 ? undefined : "muted"}>{lockoutTotal}</dd>
                </div>
                <div className="stat">
                  <dt>Gala dates</dt>
                  <dd>{galaCount?.count ?? 0}</dd>
                </div>
              </dl>

              <hr className="rule" />

              <div className="actions">
                <Link href="/admin/roster" className="btn btn-sm">
                  Manage roster
                </Link>
                <Link href="/admin/complaints" className="btn btn-sm">
                  Moderate feed
                </Link>
                <Link href="/admin/smc" className="btn btn-sm">
                  Manage SMC
                </Link>
                <Link href="/admin/canteen" className="btn btn-sm">
                  Manage canteen
                </Link>
                <Link href="/admin/logs" className="btn btn-sm">
                  Inspect logs
                </Link>
                <Link href="/admin/gala" className="btn btn-sm">
                  Manage dates
                </Link>
              </div>
            </section>

            <div className="grid">
              <div className="card stack">
                <h2>Dining table QR code</h2>
                <p className="muted small">
                  Generate printable, high-contrast SVG QR codes for mess tables.
                </p>
                <div className="actions">
                  <Link href="/admin/qr" className="btn">
                    Print QR code
                  </Link>
                </div>
              </div>

              <div className="card stack">
                <h2>System data exports</h2>
                <p className="muted small">
                  Download complete complaints, roster, logs, and audit records in XLSX or PDF.
                </p>
                <div className="actions">
                  <Link href="/admin/export" className="btn">
                    Download exports
                  </Link>
                </div>
              </div>
            </div>

            <AdminManagePanel
              admins={allAdmins}
              isSuperAdmin={session.isSuperAdmin}
              currentAdminId={session.adminId}
            />
          </div>
        </div>
      </main>
    </>
  );
}
