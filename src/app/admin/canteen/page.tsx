import { redirect } from "next/navigation";
import { getVerifiedAdminSession } from "@/lib/admin-guard";
import { db } from "@/db";
import { canteenUsers } from "@/db/schema";
import { desc } from "drizzle-orm";
import { listAllMenuItems, getCanteenStatus } from "@/lib/canteen-menu-db";
import {
  adminCreateMenuItemAction,
  adminUpdateMenuItemAction,
  adminSetMenuItemStockAction,
  adminSetMenuItemHiddenAction,
  adminSetCanteenOpenAction,
} from "@/actions/admin-menu";
import { CanteenStatusToggle } from "@/components/canteen/CanteenStatusToggle";
import { MenuEditor } from "@/components/canteen/MenuEditor";
import { AdminNav } from "../AdminNav";
import { CreateCanteenModal } from "./CreateCanteenModal";
import { CanteenManageList } from "./CanteenManageList";

export const dynamic = "force-dynamic";

const sectionHeadingStyle = {
  fontSize: "1.1rem",
  marginBottom: "12px",
  letterSpacing: "0.05em",
} as const;

export default async function AdminCanteenPage() {
  // Role-verified guard (NFR-08): a non-admin token in the admin cookie is rejected.
  const session = await getVerifiedAdminSession();
  if (!session) {
    redirect("/admin/login");
  }

  const [allCanteenUsers, menu, status] = await Promise.all([
    db.select().from(canteenUsers).orderBy(desc(canteenUsers.createdAt)),
    listAllMenuItems(),
    getCanteenStatus(),
  ]);

  return (
    <main className="page">
      <div className="container" style={{ maxWidth: "800px" }}>
        {/* ── Banner ──────────────────────────────────────────────── */}
        <div className="banner">
          <h1>MANAS HOSTEL</h1>
          <div className="subtitle">ADMINISTRATION — CANTEEN</div>
        </div>

        {/* ── Navigation ──────────────────────────────────────────── */}
        <AdminNav currentPath="/admin/canteen" session={session} />

        {/* ── Canteen Staff Accounts ───────────────────────────────── */}
        <section aria-labelledby="canteen-staff-heading" style={{ marginBottom: "24px" }}>
          <h2 id="canteen-staff-heading" style={sectionHeadingStyle}>
            CANTEEN STAFF ACCOUNTS
          </h2>

          {/* ── Provisioning Action ─────────────────────────────────── */}
          <CreateCanteenModal />

          {/* ── Accounts List ───────────────────────────────────────── */}
          <CanteenManageList users={allCanteenUsers} />
        </section>

        {/* ── Canteen Status (admin-guarded, audit-logged) ─────────── */}
        <section aria-labelledby="canteen-status-heading" style={{ marginBottom: "24px" }}>
          <h2 id="canteen-status-heading" style={sectionHeadingStyle}>
            CANTEEN STATUS
          </h2>
          <CanteenStatusToggle {...status} action={adminSetCanteenOpenAction} />
        </section>

        {/* ── Menu (admin-guarded, audit-logged) ──────────────────── */}
        <section aria-labelledby="canteen-menu-heading" style={{ marginBottom: "24px" }}>
          <h2 id="canteen-menu-heading" style={sectionHeadingStyle}>
            MENU
          </h2>
          <MenuEditor
            items={menu}
            actions={{
              create: adminCreateMenuItemAction,
              update: adminUpdateMenuItemAction,
              setStock: adminSetMenuItemStockAction,
              setHidden: adminSetMenuItemHiddenAction,
            }}
          />
        </section>
      </div>
    </main>
  );
}
