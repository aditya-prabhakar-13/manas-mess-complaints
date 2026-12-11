import { redirect } from "next/navigation";
import { getCanteenSession } from "@/lib/auth";
import { getCanteenStatus, listAllMenuItems } from "@/lib/canteen-menu-db";
import {
  createMenuItemAction,
  setCanteenOpenAction,
  setMenuItemHiddenAction,
  setMenuItemStockAction,
  updateMenuItemAction,
} from "@/actions/canteen-menu";
import { CanteenStaffNav } from "@/components/canteen/CanteenStaffNav";
import { CanteenStatusToggle } from "@/components/canteen/CanteenStatusToggle";
import { MenuEditor } from "@/components/canteen/MenuEditor";

export const dynamic = "force-dynamic";

// Canteen staff menu management (REQ-30, REQ-31). Binds canteen-session actions only.
export default async function CanteenMenuPage() {
  const session = await getCanteenSession();
  if (!session) {
    redirect("/canteen/login");
  }

  const [items, status] = await Promise.all([listAllMenuItems(), getCanteenStatus()]);

  return (
    <main className="page">
      <div className="container" style={{ maxWidth: "800px" }}>
        {/* ── Banner ──────────────────────────────────────────────── */}
        <div className="banner">
          <h1>MANAS HOSTEL</h1>
          <div className="subtitle">CANTEEN — MENU</div>
        </div>

        <CanteenStaffNav currentPath="/canteen/menu" username={session.username} />

        <CanteenStatusToggle {...status} action={setCanteenOpenAction} />

        <MenuEditor
          items={items}
          actions={{
            create: createMenuItemAction,
            update: updateMenuItemAction,
            setStock: setMenuItemStockAction,
            setHidden: setMenuItemHiddenAction,
          }}
        />
      </div>
    </main>
  );
}
