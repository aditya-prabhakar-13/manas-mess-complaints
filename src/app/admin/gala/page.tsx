import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { db } from "@/db";
import { galaDates } from "@/db/schema";
import { desc } from "drizzle-orm";
import { AdminNav } from "../AdminNav";
import { GalaDateList } from "./GalaDateList";

export const dynamic = "force-dynamic";

export default async function AdminGalaPage() {
  const session = await getAdminSession();
  if (!session) {
    redirect("/admin/login");
  }

  const allGalaDates = await db
    .select()
    .from(galaDates)
    .orderBy(desc(galaDates.galaDate));

  return (
    <>
      <AdminNav currentPath="/admin/gala" session={session} />
      <main id="main" className="page">
        <div className="wrap wrap-m">
          <div className="page-head">
            <div>
              <h1>Gala dinner dates</h1>
            </div>
          </div>

          {/* Gala dates list and schedule form */}
          <GalaDateList dates={allGalaDates} />
        </div>
      </main>
    </>
  );
}
