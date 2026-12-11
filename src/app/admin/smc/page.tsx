import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { db } from "@/db";
import { smcUsers } from "@/db/schema";
import { desc } from "drizzle-orm";
import { AdminNav } from "../AdminNav";
import { CreateSmcModal } from "./CreateSmcModal";
import { SmcManageList } from "./SmcManageList";

export const dynamic = "force-dynamic";

export default async function AdminSmcPage() {
  const session = await getAdminSession();
  if (!session) {
    redirect("/admin/login");
  }

  const allSmcUsers = await db
    .select()
    .from(smcUsers)
    .orderBy(desc(smcUsers.createdAt));

  return (
    <>
      <AdminNav currentPath="/admin/smc" session={session} />
      <main id="main" className="page">
        <div className="wrap wrap-m">
          <div className="page-head">
            <div>
              <h1>SMC accounts</h1>
            </div>
            <div className="actions">
              <CreateSmcModal />
            </div>
          </div>

          <SmcManageList users={allSmcUsers} />
        </div>
      </main>
    </>
  );
}
