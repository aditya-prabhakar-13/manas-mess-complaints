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
    <>
      <AdminNav currentPath="/admin/canteen" session={session} />
      <main id="main" className="page">
        <div className="wrap wrap-m">
          <div className="page-head">
            <div>
              <h1>Canteen</h1>
            </div>
            <div className="actions">
              <CreateCanteenModal />
            </div>
          </div>

          <div className="stack-l">
            {/* Canteen staff accounts */}
            <section aria-labelledby="canteen-staff-heading" className="stack">
              <h2 id="canteen-staff-heading">Canteen staff accounts</h2>
              <CanteenManageList users={allCanteenUsers} />
            </section>

            {/* Canteen status (admin-guarded, audit-logged) */}
            <section aria-label="Canteen status" className="stack">
              <CanteenStatusToggle {...status} action={adminSetCanteenOpenAction} />
            </section>

            {/* Menu (admin-guarded, audit-logged) */}
            <section aria-label="Menu" className="stack">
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
        </div>
      </main>
    </>
  );
}
